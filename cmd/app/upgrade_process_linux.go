package app

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"syscall"
	"time"
)

func asUser(cmd *exec.Cmd, uid uint32) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Credential: &syscall.Credential{Uid: uid, Gid: uid}}
}

func (m *manager) api(ctx context.Context, dir string, args ...string) *exec.Cmd {
	if m.config != "" {
		args = append(args, "--config", m.config)
	}
	cmd := exec.CommandContext(ctx, apiExecutable(dir), args...)
	asUser(cmd, 10001)
	cmd.Env = append(os.Environ(), "KNOWLEDGE_CORE_COMBINED=1", "KNOWLEDGE_CORE_CANDIDATE=0", "KNOWLEDGE_CORE_MANAGED=0")
	if m.supported() {
		cmd.Env = append(cmd.Env, "KNOWLEDGE_CORE_MANAGED=1", "INKYLA_MAJOR_UPGRADE=1")
	}
	return cmd
}

func webCommand(dir string) *exec.Cmd {
	cmd := exec.Command("node", "server.js")
	cmd.Dir = dir + "/web"
	cmd.Env = webEnvironment()
	asUser(cmd, 10002)
	return cmd
}

func initCache(dir string) error {
	cache := cacheDir + "/" + filepath.Base(dir)
	if err := os.MkdirAll(cache, 0700); err != nil {
		return err
	}
	return os.Chown(cache, 10002, 10002)
}

func probeBuild(ctx context.Context, build buildInfo) error {
	var api struct{ Data buildInfo }
	var web buildInfo
	raw, err := fetchProbe(ctx, "/api/v1/version")
	if err != nil || json.Unmarshal(raw, &api) != nil || api.Data.Version != build.Version || api.Data.Edition != build.Edition || api.Data.Commit != build.Commit[:7] {
		return errors.New("API version probe failed")
	}
	raw, err = fetchProbe(ctx, "/build-info.json")
	if err != nil || json.Unmarshal(raw, &web) != nil || web != build {
		return errors.New("Web version probe failed")
	}
	home, err := fetchProbe(ctx, "/")
	if err != nil {
		return err
	}
	asset := regexp.MustCompile(`"(/_next/static/[^"]+\.js[^"]*)"`).FindSubmatch(home)
	if len(asset) != 2 || !healthy(ctx, webOrigin+string(asset[1])) || !healthy(ctx, apiOrigin+"/readyz") {
		return errors.New("application probe failed")
	}
	return nil
}

// Boot Web alone before giving the candidate API access to the live database.
// 先单独试启 Web，再允许候选 API 接触实际数据库。
func (m *manager) preflight(ctx context.Context, dir string) error {
	if err := initCache(dir); err != nil {
		return err
	}
	web, err := startChild("Web", webCommand(dir))
	if err != nil {
		return err
	}
	defer web.stop(10 * time.Second)
	return waitReady(ctx, web, nil, webOrigin+"/build-info.json")
}

func (m *manager) start(ctx context.Context, dir string, candidate bool) (*os.File, error) {
	build, err := readBuild(dir)
	if err != nil {
		return nil, err
	}
	if err = initCache(dir); err != nil {
		return nil, err
	}
	api := m.api(context.Background(), dir, "--http-address=127.0.0.1", "--http-port=8081")
	var activate *os.File
	if candidate {
		read, write, err := os.Pipe()
		if err != nil {
			return nil, err
		}
		defer read.Close()
		activate = write
		api.Stdin = read
		api.Env = append(api.Env, "KNOWLEDGE_CORE_CANDIDATE="+dir)
	}
	pair, err := startServices(ctx, api, webCommand(dir), apiOrigin, webOrigin)
	if err == nil && candidate {
		for i := 0; i < 3; i++ {
			if err = probeBuild(ctx, build); err == nil || ctx.Err() != nil {
				break
			}
		}
	}
	if err != nil {
		if activate != nil {
			activate.Close()
		}
		if pair != nil {
			pair.stop()
		}
		return nil, err
	}
	m.pair = pair
	return activate, nil
}
