package app

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"
	"testing"

	"github.com/HappyLadySauceM/inkyla/pkg/version"
)

func TestUnpackRelease(t *testing.T) {
	for _, tc := range []struct {
		name string
		kind byte
		ok   bool
	}{
		{"web/server.js", tar.TypeReg, true}, {"web/../api", tar.TypeReg, false}, {"/api", tar.TypeReg, false}, {"web/cache", tar.TypeSymlink, false}, {"api/binary", tar.TypeLink, false}, {"current.json", tar.TypeReg, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var b bytes.Buffer
			z := gzip.NewWriter(&b)
			w := tar.NewWriter(z)
			for _, h := range []*tar.Header{{Name: "web/", Typeflag: tar.TypeDir}, {Name: "api/", Typeflag: tar.TypeDir}, {Name: tc.name, Typeflag: tc.kind, Mode: 06777}} {
				if err := w.WriteHeader(h); err != nil {
					t.Fatal(err)
				}
			}
			if err := w.Close(); err != nil {
				t.Fatal(err)
			}
			if err := z.Close(); err != nil {
				t.Fatal(err)
			}
			dir := t.TempDir()
			if err := unpackRelease(t.Context(), &b, dir); (err == nil) != tc.ok {
				t.Fatalf("unexpected result %v", err)
			}
			if tc.ok {
				info, err := os.Stat(dir + "/" + tc.name)
				if err != nil || info.Mode() != 0755 {
					t.Fatal("unsafe mode", err)
				}
			}
		})
	}
}

func TestActiveUpgrade(t *testing.T) {
	target := version.Target{Version: "v3.0.0", ManifestSHA256: "digest"}
	m := manager{journal: journal{Jobs: []version.Job{{ID: "a", Target: target, Phase: "preparing"}}}}
	for _, digest := range []string{"digest", "other"} {
		target.ManifestSHA256 = digest
		reply, begin, err := m.accept(version.Request{Target: target, Actor: "owner"})
		if err != nil || begin || reply.Conflict != (digest != "digest") || reply.Jobs[0].ID != "a" {
			t.Fatal("incorrect duplicate handling", reply, err)
		}
	}
}

func TestMaintenanceGate(t *testing.T) {
	g := maintenanceGate{handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })}
	for _, path := range []string{"/", "/readyz", "/api/v1/admin/updates/install", "/livez"} {
		res := httptest.NewRecorder()
		g.ServeHTTP(res, httptest.NewRequest("GET", path, nil))
		if path == "/livez" {
			if res.Code != 200 {
				t.Fatal("liveness blocked")
			}
		} else if res.Code != 503 || res.Header().Get("Retry-After") == "" {
			t.Fatal("gateway open", path)
		}
	}
	g.set(true)
	res := httptest.NewRecorder()
	g.ServeHTTP(res, httptest.NewRequest("GET", "/", nil))
	if res.Code != 200 {
		t.Fatal("gateway still closed")
	}
}

func TestMaintenanceProgress(t *testing.T) {
	g := maintenanceGate{handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })}
	const path = "/api/v1/admin/updates"
	read := func(method, url, id string, code int, phase, download string) {
		t.Helper()
		req := httptest.NewRequest(method, url, nil)
		req.Header.Set("X-Inkyla-Job", id)
		res := httptest.NewRecorder()
		g.ServeHTTP(res, req)
		if res.Code != code || res.Header().Get("X-Inkyla-Update-Phase") != phase || res.Header().Get("X-Inkyla-Download") != download {
			t.Fatalf("unexpected progress %d %v", res.Code, res.Header())
		}
	}
	g.report(updateProgress{id: "job", phase: "backup"})
	read("GET", path, "", 503, "", "")
	read("GET", path, "other", 503, "", "")
	read("POST", path, "job", 503, "", "")
	read("GET", "/", "job", 503, "", "")
	read("GET", path, "job", 503, "backup", "")
	g.set(true)
	g.report(updateProgress{id: "next", phase: "preparing", downloaded: 10, size: 42})
	read("GET", path, "job", 200, "", "")
	read("GET", path, "next", 200, "preparing", "10/42")
}

func TestPanelImagePriority(t *testing.T) {
	j := journal{Build: buildInfo{Version: "v3.3.0"}}
	for _, v := range []string{"", "v3.2.9", "v3.3.0", "v3.4.0-rc.1", "latest"} {
		if j.needsPanelImage(v) {
			t.Errorf("unexpected image activation %s", v)
		}
	}
	if !j.needsPanelImage("v3.10.0") {
		t.Fatal("newer stable image was ignored")
	}
	j.Jobs = []version.Job{{Actor: "1panel", Target: version.Target{Version: "v3.10.0"}, From: "v3.3.0", Phase: "failed"}}
	if j.needsPanelImage("v3.10.0") || !j.needsPanelImage("v3.10.1") {
		t.Fatal("retry policy did not distinguish image versions")
	}
}

func TestManagedBuildExecutables(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"/api", "/web/public"} {
		if err := os.MkdirAll(dir+name, 0755); err != nil {
			t.Fatal(err)
		}
	}
	arch := ""
	if goruntime.GOARCH == "arm64" {
		arch = "arm64"
	}
	metadata, err := json.Marshal(buildInfo{Arch: arch, Version: "v3.0.0", Edition: "free", Commit: strings.Repeat("1", 40)})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"/manifest.json", "/web/public/build-info.json", "/web/server.js"} {
		if err := os.WriteFile(dir+name, metadata, 0644); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := readBuild(dir); err == nil {
		t.Fatal("accepted a build without an API")
	}
	for _, name := range []string{"inkyla", "knowledge-core"} {
		path := dir + "/api/" + name
		if err := os.WriteFile(path, nil, 0755); err != nil {
			t.Fatal(err)
		}
		if _, err := readBuild(dir); err != nil {
			t.Fatal(err)
		}
		if cmd := (&manager{}).api(t.Context(), dir); cmd.Path != path {
			t.Fatalf("launcher selected %s, want %s", cmd.Path, path)
		}
		if name == "inkyla" {
			if err := os.Remove(path); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := os.Mkdir(dir+"/api/inkyla", 0755); err != nil {
		t.Fatal(err)
	}
	if _, err := readBuild(dir); err == nil {
		t.Fatal("ignored an invalid new entry point")
	}
}

func TestV3PanelBoundary(t *testing.T) {
	for _, tc := range []struct {
		source  string
		edition string
		target  string
		want    bool
	}{
		{"v2.6.0", "free", "v2.7.0", false},
		{"v2.7.0", "", "v3.0.0", false},
		{"v2.7.0", "", "v2.7.0", false},
		{"v3.0.0", "free", "v3.0.0", false},
		{"v3.0.0", "pro", "v3.0.1", true},
		{"v3.0.1", "pro", "v3.0.0", false},
	} {
		j := journal{Build: buildInfo{Version: tc.source, Edition: tc.edition}}
		if j.needsPanelImage(tc.target) != tc.want {
			t.Fatalf("panel image decision %+v", tc)
		}
		job := version.Job{Actor: "1panel", From: tc.source, Target: version.Target{Version: tc.target}}
		next := buildInfo{Version: tc.target, Edition: tc.edition}
		if validCandidate(j.Build, next, job) != tc.want {
			t.Fatalf("recovery accepted wrong version %+v", tc)
		}
		next.Edition = "free"
		if tc.edition == "free" {
			next.Edition = "pro"
		}
		if validCandidate(j.Build, next, job) {
			t.Fatalf("panel changed editions %+v", tc)
		}
	}
}

func TestValidateEditionPackage(t *testing.T) {
	const sql = "SELECT 1;\n"
	checksum := fmt.Sprintf("%x", sha256.Sum256([]byte(sql)))
	active := buildInfo{Arch: goruntime.GOARCH, Version: "v3.0.0", Edition: "free", Commit: strings.Repeat("1", 40)}
	candidate := buildInfo{Arch: goruntime.GOARCH, Version: active.Version, Edition: "pro", Commit: active.Commit}
	write := func(path, body string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0755); err != nil {
			t.Fatal(err)
		}
	}
	build := func(info buildInfo) string {
		dir := t.TempDir()
		meta, err := json.Marshal(info)
		if err != nil {
			t.Fatal(err)
		}
		for _, f := range []string{"/manifest.json", "/web/public/build-info.json", "/web/server.js", "/api/inkyla"} {
			write(dir+f, string(meta))
		}
		write(dir+"/sql/sqlite/001.sql", sql)
		write(dir+"/sql/migrations/core/001.sql", sql)
		return dir
	}
	old := build(active)
	for _, tc := range []struct {
		name   string
		change func(string, *version.Release)
	}{
		{"valid", nil},
		{"wrong architecture", func(dir string, _ *version.Release) {
			info := candidate
			info.Arch = "arm64"
			if goruntime.GOARCH == "arm64" {
				info.Arch = ""
			}
			meta, _ := json.Marshal(info)
			write(dir+"/manifest.json", string(meta))
			write(dir+"/web/public/build-info.json", string(meta))
		}},
		{"unsigned build edition", func(dir string, _ *version.Release) {
			meta, _ := json.Marshal(buildInfo{Version: candidate.Version, Commit: candidate.Commit})
			write(dir+"/manifest.json", string(meta))
			write(dir+"/web/public/build-info.json", string(meta))
		}},
		{"web edition", func(dir string, _ *version.Release) {
			info := candidate
			info.Edition = "free"
			meta, _ := json.Marshal(info)
			write(dir+"/web/public/build-info.json", string(meta))
		}},
		{"wrong source edition", func(_ string, r *version.Release) { r.FromEdition = "pro" }},
		{"wrong target edition", func(_ string, r *version.Release) { r.Edition = "free" }},
		{"wrong commit", func(_ string, r *version.Release) { r.Commit = strings.Repeat("2", 40) }},
		{"non-reversible", func(_ string, r *version.Release) { r.RollbackCompatible = false }},
		{"sqlite changed", func(dir string, r *version.Release) {
			write(dir+"/sql/sqlite/001.sql", "SELECT 2;\n")
			r.Migrations.SQLite[0].SHA256 = fmt.Sprintf("%x", sha256.Sum256([]byte("SELECT 2;\n")))
		}},
		{"extra postgres", func(dir string, r *version.Release) {
			write(dir+"/sql/migrations/core/002.sql", sql)
			r.Migrations.Postgres = append(r.Migrations.Postgres, version.Migration{Name: "core/002.sql", SHA256: checksum})
		}},
		{"postgres signed digest mismatch", func(_ string, r *version.Release) { r.Migrations.Postgres[0].SHA256 = active.Commit }},
		{"sqlite signed digest mismatch", func(_ string, r *version.Release) { r.Migrations.SQLite[0].SHA256 = active.Commit }},
		{"sqlite line endings changed", func(dir string, _ *version.Release) { write(dir+"/sql/sqlite/001.sql", "SELECT 1;\r\n") }},
		{"postgres absent", func(_ string, r *version.Release) { r.Migrations.Postgres = nil }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := build(candidate)
			r := &version.Release{Version: active.Version, Edition: candidate.Edition, FromEdition: active.Edition, Commit: candidate.Commit, RollbackCompatible: true}
			r.Migrations.SQLite = []version.Migration{{Name: "001.sql", SHA256: checksum}}
			r.Migrations.Postgres = []version.Migration{{Name: "core/001.sql", SHA256: checksum}}
			if tc.change != nil {
				tc.change(dir, r)
			}
			if err := validateRelease(old, dir, active, r); (err == nil) != (tc.change == nil) {
				t.Fatalf("unexpected installation decision: %v", err)
			}
		})
	}
}

func TestManagedStorageCombinations(t *testing.T) {
	for _, db := range []string{"sqlite", "postgres", "unknown"} {
		for _, media := range []string{"local", "s3", "unknown"} {
			var m manager
			m.cfg.Database.Driver, m.cfg.Media.Driver = db, media
			m.cfg.Database.Path = "/var/lib/knowledge-core/data/blog.db"
			m.cfg.Media.LocalRoot = "/var/lib/knowledge-core/data/media"
			if m.supported() != (db != "unknown" && media != "unknown") {
				t.Fatalf("storage %s, %s", db, media)
			}
			m.cfg.Database.Path = "/var/lib/knowledge-core/data/../outside"
			m.cfg.Media.LocalRoot = "/var/lib/knowledge-core/data-other/media"
			if m.supported() != (db == "postgres" && media == "s3") {
				t.Fatalf("local path validation %s, %s", db, media)
			}
		}
	}
}

func TestLinkEntryPoints(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		mode       os.FileMode
		linked     bool
	}{
		{"identical", "app", 0755, true}, {"different", "old", 0755, false}, {"permissions", "app", 0644, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.Mkdir(dir+"/api", 0755); err != nil {
				t.Fatal(err)
			}
			a, b := dir+"/api/inkyla", dir+"/api/knowledge-core"
			if err := os.WriteFile(a, []byte("app"), 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(b, []byte(tc.body), tc.mode); err != nil {
				t.Fatal(err)
			}
			if err := linkEntryPoints(dir); err != nil {
				t.Fatal(err)
			}
			x, err := os.Stat(a)
			if err != nil {
				t.Fatal(err)
			}
			y, err := os.Stat(b)
			if err != nil {
				t.Fatal(err)
			}
			if os.SameFile(x, y) != tc.linked {
				t.Fatal("incorrect entry point sharing")
			}
		})
	}
}
