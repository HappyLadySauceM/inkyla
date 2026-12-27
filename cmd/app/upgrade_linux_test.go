package app

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"net/http"
	"net/http/httptest"
	"os"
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
	target := version.Target{Version: "v2.0.0", ManifestSHA256: "digest"}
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

func TestPanelImagePriority(t *testing.T) {
	j := journal{Build: buildInfo{Version: "v2.3.0"}}
	for _, v := range []string{"", "v2.2.9", "v2.3.0", "v2.4.0-rc.1", "latest"} {
		if j.needsPanelImage(v) {
			t.Errorf("unexpected image activation %s", v)
		}
	}
	if !j.needsPanelImage("v2.10.0") {
		t.Fatal("newer stable image was ignored")
	}
	j.Jobs = []version.Job{{Actor: "1panel", Target: version.Target{Version: "v2.10.0"}, From: "v2.3.0", Phase: "failed"}}
	if j.needsPanelImage("v2.10.0") || !j.needsPanelImage("v2.10.1") {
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
	metadata := []byte(`{"version":"v2.0.0","commit":"0123456789012345678901234567890123456789"}`)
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
