package app

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	appoptions "github.com/HappyLadySauceM/inkyla/cmd/app/options"
	"github.com/HappyLadySauceM/inkyla/cmd/app/svc"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"github.com/spf13/cobra"
	"golang.org/x/sys/unix"
	"log"
	"maps"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"
)

type manager struct {
	journal
	config string
	cfg    config.Config
	pair   *services
	gate   maintenanceGate
}

func (m *manager) phase(phase string) error {
	if err := m.journal.phase(phase); err != nil {
		return err
	}
	m.reportPhase()
	return nil
}

func (m *manager) reportPhase() {
	if m.active() {
		m.gate.report(updateProgress{id: m.Jobs[0].ID, phase: m.Jobs[0].Phase})
	} else {
		m.gate.report(updateProgress{})
	}
}

func (m *manager) localPaths() []string {
	var paths []string
	if m.cfg.Database.Driver == "sqlite" {
		paths = append(paths, m.cfg.Database.Path)
	}
	if m.cfg.Media.Driver == "local" {
		paths = append(paths, m.cfg.Media.LocalRoot)
	}
	return paths
}

func (m *manager) supported() bool {
	if (m.cfg.Database.Driver != "sqlite" && m.cfg.Database.Driver != "postgres") || (m.cfg.Media.Driver != "local" && m.cfg.Media.Driver != "s3") {
		return false
	}
	for _, path := range m.localPaths() {
		abs, err := filepath.Abs(path)
		if err != nil || !strings.HasPrefix(abs, "/var/lib/knowledge-core/data/") {
			return false
		}
	}
	return true
}

func (m *manager) upgrade(ctx context.Context, compatible bool) error {
	if err := m.checkConfig(); err != nil {
		log.Printf("configuration changed: %v", err)
		if m.pair == nil {
			return err
		}
		return m.phase("failed")
	}
	if err := m.phase("draining"); err != nil {
		return err
	}
	m.gate.set(false)
	drained := make(chan struct{})
	go func() { m.gate.active.Wait(); close(drained) }()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-drained:
	case <-time.After(15 * time.Second):
		return errors.New("gateway drain timed out")
	}
	var err error
	if m.pair != nil {
		err = m.pair.stop()
		m.pair = nil
	}
	old := updatesDir + "/" + m.Current
	if err == nil {
		err = m.backup(ctx, old)
	}
	if err == nil && !m.schemaMatches(ctx, old) {
		err = errors.New("source migration history mismatch")
	}
	if err == nil {
		if err = m.phase("preflight"); err != nil {
			return err
		}
		err = m.preflight(ctx, updatesDir+"/"+m.Jobs[0].ID)
	}
	if err != nil {
		log.Printf("upgrade aborted before switching: %v", err)
		if err = m.phase("failed"); err != nil {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		_, err = m.start(ctx, old, false)
		return err
	}
	return m.verify(ctx, compatible)
}

func (m *manager) accept(req version.Request) (version.Reply, bool, error) {
	reply := version.Reply{Jobs: m.Jobs, ProReady: m.supported() && version.ProDownloadsReady()}
	if req.Actor == "" {
		return reply, false, nil
	}
	if m.active() {
		reply.Conflict = m.Jobs[0].Target != req.Target
		return reply, false, nil
	}
	active, err := readBuild(updatesDir + "/" + m.Current)
	if err != nil || active != m.Build {
		return reply, false, errors.New("active release changed")
	}
	if !m.supported() || !version.CanStage(active.info(), req.Target) || len(req.Actor) > 128 || req.Actor == "1panel" {
		reply.Conflict = true
		return reply, false, nil
	}
	if err := m.begin(req.Actor, req.Target); err != nil {
		return reply, false, err
	}
	return version.Reply{Jobs: m.Jobs}, true, nil
}

func (m *manager) begin(actor string, target version.Target) error {
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return err
	}
	job := version.Job{ID: fmt.Sprintf("%x", id), Target: target, Actor: actor, From: m.Build.Version, Started: time.Now().UTC(), Phase: "preparing"}
	m.Jobs = append([]version.Job{job}, m.Jobs[:min(9, len(m.Jobs))]...)
	return m.phase("preparing")
}

// Only a newer panel image can supersede a persisted release. Do not repeat
// a failed migration on every restart or downgrade a newer in-app update.
// 仅使用更高版本的面板镜像，避免重启时重复失败的迁移或降级后台已安装的版本。
func (j *journal) needsPanelImage(target string) bool {
	if !version.CanAdvance(j.Build.Version, target) {
		return false
	}
	for _, job := range j.Jobs {
		if job.Actor == "1panel" && job.Version == target && job.From == j.Build.Version {
			return false
		}
	}
	return true
}

func (m *manager) startInstalled(ctx context.Context) error {
	target := os.Getenv("KNOWLEDGE_CORE_PANEL_IMAGE")
	old := updatesDir + "/" + m.Current
	if version.BridgeImage(m.Build.Version, version.Version) && m.needsPanelImage(version.Version) {
		target = version.Version
		if m.Build.Edition == "pro" {
			return m.startProBridge(ctx, old)
		}
	}
	if m.needsPanelImage(target) {
		image, err := readBuild(seedDir)
		if err != nil || image.Version != target {
			return errors.New("panel template does not match image")
		}
		if image.Edition != m.Build.Edition {
			_, err = m.start(ctx, old, false)
			return err
		}
		if err = m.begin("1panel", version.Target{Version: target}); err != nil {
			return err
		}
		compatible, err := m.stageImage(ctx, old)
		if err == nil {
			return m.upgrade(ctx, compatible)
		}
		log.Printf("panel image preparation failed: %v", err)
		if err = m.phase("failed"); err != nil {
			return err
		}
	}
	_, err := m.start(ctx, old, false)
	return err
}

func (m *manager) stageImage(ctx context.Context, old string) (bool, error) {
	before, err := releaseMigrations(old)
	if err != nil {
		return false, err
	}
	after, err := releaseMigrations(seedDir)
	if err != nil {
		return false, err
	}
	for name, hash := range before {
		if after[name] != hash {
			return false, errors.New("applied migration changed")
		}
	}
	beforePG, err := migrationFiles(filepath.Join(old, "sql", "migrations"), false)
	if err != nil {
		return false, err
	}
	afterPG, err := migrationFiles(filepath.Join(seedDir, "sql", "migrations"), false)
	if err != nil {
		return false, err
	}
	for name, hash := range beforePG {
		if afterPG[name] != hash {
			return false, errors.New("applied PostgreSQL migration changed")
		}
	}
	if err = copySeed(ctx, updatesDir+"/"+m.Jobs[0].ID); err != nil {
		return false, err
	}
	return maps.Equal(before, after) && maps.Equal(beforePG, afterPG), m.precheck(ctx)
}

func (m *manager) precheck(ctx context.Context) error {
	var size int64
	for _, path := range m.localPaths() {
		err := filepath.WalkDir(path, func(_ string, d os.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if err = ctx.Err(); err != nil {
				return err
			}
			if d.Type().IsRegular() {
				info, err := d.Info()
				if err != nil {
					return err
				}
				size += info.Size()
			}
			return nil
		})
		if err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	if err := checkSpace(backupDir, size); err != nil {
		return err
	}
	if m.cfg.Database.Driver == "postgres" {
		return nil
	}
	return checkSpace(filepath.Dir(m.cfg.Database.Path), size)
}

func (m *manager) run(ctx context.Context, retry bool) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer func() {
		if m.pair != nil {
			m.pair.stop()
		}
	}()
	m.reportPhase()
	m.gate.handler = gateway(apiOrigin, webOrigin)
	server := &http.Server{Addr: ":3000", Handler: &m.gate, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}
	defer server.Close()
	failure := make(chan error, 1)
	go func() { failure <- server.ListenAndServe(); cancel() }()
	if m.active() {
		job := m.Jobs[0]
		if job.Phase == "recovery" && !retry {
			<-ctx.Done()
			return ctx.Err()
		}
		_, root, err := readBackupArchive(ctx, backupDir+"/"+job.Backup)
		if err != nil {
			return err
		}
		root.Close()
		if err = m.verify(ctx, m.Pending.Version == m.Build.Version && m.Pending.Edition == "pro" && m.Build.Edition == "free"); err != nil {
			return err
		}
	} else if err := m.startInstalled(ctx); err != nil {
		return err
	}
	calls := make(chan controlCall)
	os.Remove(version.ControlSocket)
	listener, err := net.Listen("unix", version.ControlSocket)
	if err != nil {
		return err
	}
	defer listener.Close()
	if err = os.Chmod(version.ControlSocket, 0660); err != nil {
		return err
	}
	if err = os.Chown(version.ControlSocket, 0, 10001); err != nil {
		return err
	}
	go serveControl(ctx, listener, calls)
	m.gate.set(true)
	type prepared struct {
		compatible bool
		err        error
	}
	ready := make(chan prepared, 1)
	var preparing sync.WaitGroup
	defer func() { cancel(); preparing.Wait() }()
	for {
		select {
		case <-ctx.Done():
			drain, end := context.WithTimeout(context.Background(), 10*time.Second)
			defer end()
			server.Shutdown(drain)
			select {
			case err := <-failure:
				return err
			default:
				return nil
			}
		case <-m.pair.api.done:
			return m.pair.api.exited()
		case <-m.pair.web.done:
			return m.pair.web.exited()
		case call, ok := <-calls:
			if !ok {
				return errors.New("control listener failed")
			}
			reply, begin, err := m.accept(call.req)
			if err != nil {
				return err
			}
			reply.Jobs = slices.Clone(reply.Jobs)
			call.reply <- reply
			if begin {
				job, old := m.Jobs[0], updatesDir+"/"+m.Current
				preparing.Go(func() {
					prepare, end := context.WithTimeout(ctx, 20*time.Minute)
					defer end()
					compatible, err := prepareRelease(prepare, old, job, m.gate.report)
					if err == nil {
						err = m.precheck(prepare)
					}
					ready <- prepared{compatible, err}
				})
			}
		case result := <-ready:
			if result.err != nil {
				log.Printf("release preparation failed: %v", result.err)
				if err := m.phase("failed"); err != nil {
					return err
				}
				m.prune()
			} else {
				if err := m.upgrade(ctx, result.compatible); err != nil {
					return err
				}
				m.gate.set(true)
				m.prune()
			}
		}
	}
}

func runManaged(ctx context.Context, configPath string, retry bool) error {
	if os.Geteuid() != 0 {
		return errors.New("managed launcher requires container root for privilege separation")
	}
	cfg, err := loadManagedConfig(configPath)
	if err != nil {
		return err
	}
	if err := svc.RegisterProDownloads(cfg.Database); err != nil {
		return err
	}
	m := &manager{config: configPath, cfg: cfg}
	mounts, err := os.ReadFile("/proc/self/mountinfo")
	if err != nil {
		return err
	}
	for _, dir := range []string{updatesDir, backupDir, "/var/lib/knowledge-core/data"} {
		mounted := false
		for line := range strings.SplitSeq(string(mounts), "\n") {
			fields := strings.Fields(line)
			if len(fields) > 5 && fields[4] == dir && !strings.Contains(line, " - tmpfs ") {
				mounted = true
				break
			}
		}
		if !mounted {
			return fmt.Errorf("missing persistent mount: %s", dir)
		}
	}
	lock, err := os.Open(updatesDir)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err = unix.Flock(int(lock.Fd()), unix.LOCK_EX|unix.LOCK_NB); err != nil {
		return err
	}
	info, err := lock.Stat()
	if err != nil || info.Sys().(*syscall.Stat_t).Uid != 0 || info.Mode().Perm()&0022 != 0 {
		return errors.New("upgrade volume must be root-owned and protected")
	}
	if !m.supported() {
		if _, err = os.Stat(statePath); !os.IsNotExist(err) {
			return errors.New("cannot switch storage on an existing managed release volume")
		}
		if err = os.Chown(cacheDir, 10002, 10002); err != nil {
			return err
		}
		return supervise(ctx, m.api(context.Background(), seedDir, "--http-address=127.0.0.1", "--http-port=8081"), webCommand(seedDir), apiOrigin, webOrigin, ":3000")
	}
	// The volume lock excludes any live producer of unfinished staging directories.
	// 持有版本卷独占锁时，不会有其他进程继续写入未完成的暂存目录。
	entries, err := os.ReadDir(updatesDir)
	if err != nil {
		return err
	}
	temporary := regexp.MustCompile(`^\.(stage|state|archive)-[0-9]+$`)
	for _, entry := range entries {
		if temporary.MatchString(entry.Name()) {
			if err = os.RemoveAll(updatesDir + "/" + entry.Name()); err != nil {
				return err
			}
		}
	}
	if err = m.load(ctx); err != nil {
		return err
	}
	m.prune()
	err = m.run(ctx, retry)
	if ctx.Err() != nil {
		return nil
	}
	return err
}

func loadManagedConfig(configPath string) (config.Config, error) {
	opts := appoptions.NewOptions()
	cmd := &cobra.Command{}
	opts.AddFlags(cmd)
	if configPath != "" {
		if err := cmd.Flags().Set("config", configPath); err != nil {
			return config.Config{}, err
		}
	}
	cfg, _, err := opts.Load(cmd)
	return cfg, err
}

func (m *manager) checkConfig() error {
	cfg, err := loadManagedConfig(m.config)
	if err != nil {
		return err
	}
	if cfg.Database != m.cfg.Database || cfg.Media != m.cfg.Media {
		return errors.New("storage configuration changed")
	}
	return nil
}

// startProBridge installs the image-matched private build through the normal backup and recovery path.
// startProBridge 经标准备份与恢复流程安装与镜像对应的私有构建。
func (m *manager) startProBridge(ctx context.Context, old string) error {
	seed, err := readBuild(seedDir)
	if err != nil || seed.Edition != "free" || seed.Version != version.Version {
		return errors.New("invalid maintenance image")
	}
	prepare, cancel := context.WithTimeout(ctx, 20*time.Minute)
	defer cancel()
	target, err := version.BridgeTarget(prepare, m.Build.info(), seed.Commit)
	if err == nil {
		if err = m.begin("1panel", target); err != nil {
			return err
		}
		var compatible bool
		compatible, err = prepareRelease(prepare, old, m.Jobs[0], m.gate.report)
		if err == nil {
			err = m.precheck(ctx)
		}
		if err == nil {
			return m.upgrade(ctx, compatible)
		}
		if saveErr := m.phase("failed"); saveErr != nil {
			return saveErr
		}
	}
	log.Printf("maintenance package unavailable, retaining installed build: %v", err)
	_, err = m.start(ctx, old, false)
	return err
}
