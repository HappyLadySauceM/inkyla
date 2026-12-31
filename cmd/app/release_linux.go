package app

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"

	"golang.org/x/mod/semver"
	"golang.org/x/sys/unix"

	"github.com/HappyLadySauceM/inkyla/pkg/version"
)

const updatesDir = "/var/lib/knowledge-core/updates"
const backupDir = "/var/lib/knowledge-core/backups"
const cacheDir = "/var/lib/knowledge-core/cache"

type buildInfo struct {
	Arch    string `json:"arch,omitempty"`
	Version string `json:"version"`
	Edition string `json:"edition,omitempty"`
	Commit  string `json:"commit"`
}

func (b buildInfo) info() version.Info {
	return version.Info{Name: "inkyla", Version: b.Version, Edition: b.Edition, Commit: b.Commit}
}

func readBuild(dir string) (buildInfo, error) {
	var build buildInfo
	raw, err := os.ReadFile(dir + "/manifest.json")
	if err != nil {
		return build, err
	}
	if json.Unmarshal(raw, &build) != nil || semver.Major(build.Version) != "v3" || len(build.Commit) != 40 {
		return build, errors.New("invalid build metadata")
	}
	arch := build.Arch
	if arch == "" {
		arch = "amd64"
	}
	if arch != goruntime.GOARCH {
		return build, errors.New("release architecture does not match launcher")
	}
	if _, err = hex.DecodeString(build.Commit); err != nil ||
		(build.Edition != "free" && build.Edition != "pro") {
		return build, errors.New("invalid build identity")
	}
	var web buildInfo
	raw, err = os.ReadFile(dir + "/web/public/build-info.json")
	if err != nil || json.Unmarshal(raw, &web) != nil || web != build {
		return build, errors.New("mismatched Web build")
	}
	for _, path := range []string{apiExecutable(dir), dir + "/web/server.js"} {
		if f, err := os.Lstat(path); err != nil || !f.Mode().IsRegular() {
			return build, errors.New("incomplete build")
		}
	}
	return build, nil
}

func checkSpace(dir string, size int64) error {
	var stat unix.Statfs_t
	if err := unix.Statfs(dir, &stat); err != nil {
		return err
	}
	if int64(stat.Bavail)*stat.Bsize < size+64<<20 {
		return errors.New("insufficient free space")
	}
	return nil
}

// Extract only ordinary files inside an empty private directory. Never restore owners or special mode bits.
// 只向空的私有目录解包普通文件，不继承归档中的属主和特殊权限位。
func unpackRelease(ctx context.Context, src io.Reader, dir string) error {
	gz, err := gzip.NewReader(backupContextReader{ctx, src})
	if err != nil {
		return err
	}
	defer gz.Close()
	const maxSize = 4 << 30
	stream := &io.LimitedReader{R: gz, N: maxSize}
	tr := tar.NewReader(stream)
	for i := 0; i < 150000; i++ {
		h, err := tr.Next()
		if err == io.EOF {
			_, err = io.Copy(io.Discard, stream)
			if stream.N == 0 {
				return errors.New("expanded release too large")
			}
			return err
		}
		if err != nil {
			return err
		}
		name := strings.TrimSuffix(h.Name, "/")
		top, _, _ := strings.Cut(name, "/")
		if !fs.ValidPath(name) || (name != "manifest.json" && top != "api" && top != "web" && top != "sql") {
			return errors.New("invalid release path")
		}
		path := filepath.Join(dir, name)
		switch h.Typeflag {
		case tar.TypeDir:
			if err = os.MkdirAll(path, 0755); err != nil {
				return err
			}
		case tar.TypeReg:
			if h.Size > stream.N {
				return errors.New("oversized release entry")
			}
			mode := os.FileMode(0644)
			if h.Mode&0111 != 0 {
				mode = 0755
			}
			f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
			if err != nil {
				return err
			}
			_, err = io.Copy(f, tr)
			if err = errors.Join(err, f.Close()); err != nil {
				return err
			}
		default:
			return errors.New("unsupported release entry")
		}
	}
	return errors.New("too many release entries")
}

func releaseMigrations(dir string) (map[string]string, error) {
	return migrationFiles(filepath.Join(dir, "sql", "sqlite"), true)
}

func migrationFiles(root string, normalize bool) (map[string]string, error) {
	hashes := map[string]string{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			return nil
		}
		if !entry.Type().IsRegular() {
			return errors.New("invalid migration file")
		}
		if !strings.HasSuffix(path, ".sql") {
			return nil
		}
		name, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if normalize {
			data = bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
		}
		hashes[filepath.ToSlash(name)] = fmt.Sprintf("%x", sha256.Sum256(data))
		return nil
	})
	if err != nil || len(hashes) == 0 {
		return nil, errors.New("missing release migrations")
	}
	return hashes, nil
}

// Only the two regular, identical entry points inside a private staging directory may share storage.
// 仅合并私有暂存目录中内容和权限一致的两个普通入口文件。
func linkEntryPoints(dir string) error {
	current, legacy := dir+"/api/inkyla", dir+"/api/knowledge-core"
	a, err := os.Lstat(current)
	if err != nil || !a.Mode().IsRegular() {
		return nil
	}
	b, err := os.Lstat(legacy)
	if err != nil || !b.Mode().IsRegular() || a.Mode() != b.Mode() || a.Size() != b.Size() || os.SameFile(a, b) {
		return nil
	}
	digest := func(name string) ([]byte, error) {
		f, err := os.Open(name)
		if err != nil {
			return nil, err
		}
		defer f.Close()
		h := sha256.New()
		_, err = io.Copy(h, f)
		return h.Sum(nil), err
	}
	x, err := digest(current)
	if err != nil {
		return err
	}
	y, err := digest(legacy)
	if err != nil || !bytes.Equal(x, y) {
		return err
	}
	tmp := dir + "/.legacy"
	if err := os.Link(current, tmp); err != nil {
		// A volume may not support hard links. Both original files remain usable.
		// 版本卷可能不支持硬链接，此时保留两份可用的原文件。
		return nil
	}
	return os.Rename(tmp, legacy)
}

func publishDir(dir, dest string) error {
	if err := os.Symlink(cacheDir+"/"+filepath.Base(dest), dir+"/web/.next/cache"); err != nil {
		return err
	}
	if err := os.Chmod(dir, 0755); err != nil {
		return err
	}
	f, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer f.Close()
	if err = unix.Syncfs(int(f.Fd())); err != nil {
		return err
	}
	if err = os.Rename(dir, dest); err != nil {
		return err
	}
	return syncBackupDirectory(filepath.Dir(dest))
}

func copySeed(ctx context.Context, dest string) error {
	dir, err := os.MkdirTemp(updatesDir, ".stage-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	err = filepath.WalkDir(seedDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err = ctx.Err(); err != nil {
			return err
		}
		if path == seedDir || d.Type()&os.ModeSymlink != 0 {
			return nil
		}
		out := dir + strings.TrimPrefix(path, seedDir)
		if d.IsDir() {
			return os.Mkdir(out, 0755)
		}
		if path == seedDir+"/api/knowledge-core" {
			a, err := os.Lstat(seedDir + "/api/inkyla")
			b, statErr := d.Info()
			if err == nil && statErr == nil && a.Mode().IsRegular() && os.SameFile(a, b) && os.Link(dir+"/api/inkyla", out) == nil {
				return nil
			}
		}
		f, err := os.Open(path)
		if err != nil {
			return err
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil {
			return err
		}
		w, err := os.OpenFile(out, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644|info.Mode()&0111)
		if err != nil {
			return err
		}
		_, err = io.Copy(w, f)
		return errors.Join(err, w.Close())
	})
	if err != nil {
		return err
	}
	if _, err = readBuild(dir); err != nil {
		return err
	}
	return publishDir(dir, dest)
}

func prepareRelease(ctx context.Context, old string, job version.Job, report func(updateProgress)) (bool, error) {
	active, err := readBuild(old)
	if err != nil || active.Version != job.From {
		return false, errors.New("active release changed")
	}
	file, err := os.CreateTemp(updatesDir, ".archive-")
	if err != nil {
		return false, err
	}
	defer file.Close()
	if err = os.Remove(file.Name()); err != nil {
		return false, err
	}
	r, err := version.DownloadWithProgress(ctx, active.info(), job.Target, file, func(n, size int64) {
		report(updateProgress{id: job.ID, phase: "preparing", downloaded: n, size: size})
	})
	if err != nil {
		return false, err
	}
	report(updateProgress{id: job.ID, phase: "unpacking"})
	if err = checkSpace(updatesDir, r.Size*4); err != nil {
		return false, err
	}
	if _, err = file.Seek(0, 0); err != nil {
		return false, err
	}
	dir, err := os.MkdirTemp(updatesDir, ".stage-")
	if err != nil {
		return false, err
	}
	defer os.RemoveAll(dir)
	if err = unpackRelease(ctx, file, dir); err != nil {
		return false, err
	}
	if err = validateRelease(old, dir, active, r); err != nil {
		return false, err
	}
	if err = linkEntryPoints(dir); err != nil {
		return false, err
	}
	return r.RollbackCompatible, publishDir(dir, updatesDir+"/"+job.ID)
}

// The archive, signed manifest and current installation must describe the same transition.
// 归档、已签名清单和实际安装状态必须指向同一次版本或版别变更。
func validateRelease(old, dir string, active buildInfo, r *version.Release) error {
	build, err := readBuild(dir)
	if err != nil || build.Version != r.Version || build.Commit != r.Commit || build.Edition != r.Edition || r.FromEdition != active.Edition {
		return errors.New("release build mismatch")
	}
	swap := active.Version == r.Version
	if swap {
		if active.Commit != build.Commit || semver.Major(active.Version) != "v3" || active.Edition != "free" || build.Edition != "pro" || !r.RollbackCompatible {
			return errors.New("invalid edition transition")
		}
	} else if !version.CanAdvance(active.Version, build.Version) || active.Edition != build.Edition {
		return errors.New("unsupported release transition")
	}
	if err := checkInventory(old, dir, "sqlite", r.Migrations.SQLite, swap); err != nil {
		return err
	}
	return checkInventory(old, dir, "migrations", r.Migrations.Postgres, swap)
}

// Replacing an edition must not add migrations, even if the local database is SQLite.
// 同版换包不得新增迁移，使用 SQLite 的实例也要核对 PostgreSQL 清单。
func checkInventory(old, dir, folder string, expected []version.Migration, exact bool) error {
	previous, err := migrationFiles(filepath.Join(old, "sql", folder), false)
	if err != nil {
		return err
	}
	next, err := migrationFiles(filepath.Join(dir, "sql", folder), false)
	if err != nil || len(next) != len(expected) {
		return errors.New("invalid migration inventory")
	}
	if exact && !maps.Equal(previous, next) {
		return errors.New("edition switch changes migration history")
	}
	for name, hash := range previous {
		if next[name] != hash {
			return errors.New("applied migration changed")
		}
	}
	for _, m := range expected {
		if next[m.Name] == "" || next[m.Name] != m.SHA256 {
			return errors.New("migration checksum mismatch")
		}
		delete(next, m.Name)
	}
	return nil
}
