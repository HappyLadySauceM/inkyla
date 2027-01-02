package version

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type localTransport struct{ server *httptest.Server }

func (l localTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	origin, _ := url.Parse(l.server.URL)
	local := req.Clone(req.Context())
	local.URL.Scheme, local.URL.Host = origin.Scheme, origin.Host
	return l.server.Client().Transport.RoundTrip(local)
}

func updateTestKey(t *testing.T) *ecdsa.PrivateKey {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "release.pub")
	if err := os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("KNOWLEDGE_CORE_UPDATE_PUBLIC_KEY", path)
	t.Setenv("KNOWLEDGE_CORE_UPDATE_CHECK", "true")
	t.Setenv("KNOWLEDGE_CORE_COMBINED", "1")
	return key
}

func TestManifestName(t *testing.T) {
	want := map[string]string{"amd64": "manifest", "arm64": "manifest-arm64"}
	if name, ok := want[runtime.GOARCH]; ok && manifestName() != name {
		t.Fatal(manifestName())
	}
}

func TestStableUpdateCheck(t *testing.T) {
	key := updateTestKey(t)
	otherPlatform := "linux/arm64"
	if runtime.GOARCH == "arm64" {
		otherPlatform = "linux/amd64"
	}
	platform := "linux/" + runtime.GOARCH
	newer := "available"
	if runtime.GOOS != "linux" || (runtime.GOARCH != "amd64" && runtime.GOARCH != "arm64") {
		newer = "external"
	}
	for _, tc := range []struct{ name, version, platform, runtime, want string }{
		{"new", "v3.10.0", platform, "node24-musl", newer},
		{"same", "v3.9.0", platform, "node24-musl", "current"},
		{"older", "v3.8.0", platform, "node24-musl", "current"},
		{"legacy", "v2.7.0", platform, "node24-musl", "invalid_manifest"},
		{"candidate", "v3.10.0-rc.1", platform, "node24-musl", "invalid_manifest"},
		{"platform", "v3.10.0", otherPlatform, "node24-musl", "invalid_manifest"},
		{"runtime", "v3.10.0", platform, "node26-musl", "external"},
		{"wrong branch", "v3.10.0", platform, "node24-musl", "invalid_manifest"},
		{"wrong tag", "v3.10.0", platform, "node24-musl", "invalid_manifest"},
		{"tamper", "v3.10.0", platform, "node24-musl", "invalid_signature"},
		{"redirect", "v3.10.0", platform, "node24-musl", "unavailable"},
		{"missing", "v3.10.0", platform, "node24-musl", "no_release"},
		{"draft", "v3.10.0", platform, "node24-musl", "invalid_manifest"},
		{"prerelease", "v3.10.0", platform, "node24-musl", "invalid_manifest"},
		{"missing manifest", "v3.10.0", platform, "node24-musl", "no_manifest"},
		{"rate limited", "v3.10.0", platform, "node24-musl", "unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := editionRelease()
			r.Version, r.Edition = tc.version, "free"
			r.Platform, r.Runtime = tc.platform, tc.runtime
			r.Archive = "knowledge-core-" + tc.version + "-linux-" + runtime.GOARCH + ".tar.gz"
			if tc.name == "wrong branch" {
				r.SourceBranch = "release"
			}
			if tc.name == "wrong tag" {
				r.Version = "v3.11.0"
				r.Archive = "knowledge-core-v3.11.0-linux-" + runtime.GOARCH + ".tar.gz"
			}
			raw, err := json.Marshal(r)
			if err != nil {
				t.Fatal(err)
			}
			sum := sha256.Sum256(raw)
			sig, err := ecdsa.SignASN1(rand.Reader, key, sum[:])
			if err != nil {
				t.Fatal(err)
			}
			if tc.name == "tamper" {
				raw = append(raw, ' ')
			}
			var hits atomic.Int32
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
				hits.Add(1)
				if tc.name == "redirect" {
					http.Redirect(w, req, "https://untrusted.invalid/", 302)
					return
				}
				if tc.name == "missing" {
					http.NotFound(w, req)
					return
				}
				switch req.URL.Path {
				case "/repos/HappyLadySauceM/inkyla/releases/latest":
					if req.Host != "api.github.com" {
						t.Errorf("unexpected release host %q", req.Host)
					}
					if tc.name == "rate limited" {
						w.WriteHeader(403)
						return
					}
					_ = json.NewEncoder(w).Encode(map[string]any{"tag_name": tc.version, "draft": tc.name == "draft", "prerelease": tc.name == "prerelease"})
				case "/HappyLadySauceM/inkyla/releases/download/" + tc.version + "/" + manifestName() + ".json":
					if tc.name == "missing manifest" {
						http.NotFound(w, req)
						return
					}
					_, _ = w.Write(raw)
				case "/HappyLadySauceM/inkyla/releases/download/" + tc.version + "/" + manifestName() + ".sig":
					_, _ = w.Write([]byte(base64.StdEncoding.EncodeToString(sig)))
				default:
					http.NotFound(w, req)
				}
			}))
			defer server.Close()
			t.Setenv("KNOWLEDGE_CORE_UPDATE_SOURCE", "https://untrusted.invalid/main")
			c := NewChecker()
			c.client.Transport = localTransport{server}
			c.status.Current = Info{Version: "v3.9.0", Edition: "free"}
			got := c.Check(t.Context())
			if got.State != tc.want || got.Checking || got.CheckedAt == nil {
				t.Fatalf("unexpected status: %+v", got)
			}
			count := hits.Load()
			c.Check(t.Context())
			if hits.Load() != count {
				t.Fatal("duplicate check reached server")
			}
			if tc.name == "new" {
				target := Target{Version: tc.version, ManifestSHA256: fmt.Sprintf("%x", sha256.Sum256(raw))}
				if (newer == "available") != got.Matches(target) || got.Matches(Target{Version: tc.version, ManifestSHA256: "other"}) {
					t.Fatal("checked manifest binding failed")
				}
				if got.Latest == nil || got.Latest.Version != tc.version {
					t.Fatal("missing verified version")
				}
				c.status.CheckedAt = nil
				server.Close()
				failed := c.Check(t.Context())
				if failed.Matches(target) || failed.State != "unavailable" || failed.Latest != got.Latest || failed.VerifiedAt != got.VerifiedAt {
					t.Fatal("failed refresh lost last verified metadata")
				}
			}
		})
	}
}

func TestUpdateCheckerOffline(t *testing.T) {
	t.Setenv("KNOWLEDGE_CORE_UPDATE_PUBLIC_KEY", filepath.Join(t.TempDir(), "missing"))
	for _, tc := range []struct{ enabled, want string }{{"false", "disabled"}, {"true", "missing_key"}} {
		t.Setenv("KNOWLEDGE_CORE_UPDATE_CHECK", tc.enabled)
		c := NewChecker()
		stop := c.Start(t.Context())
		stop()
		if status := c.Check(t.Context()); status.State != tc.want || status.CheckedAt != nil {
			t.Fatal(status)
		}
	}
}

func TestUpdateCheckCancellation(t *testing.T) {
	started := make(chan struct{})
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
	}))
	defer s.Close()
	c := &Checker{client: &http.Client{Transport: localTransport{s}}}
	c.status.Current = Info{Version: "v3.0.0", Edition: "free"}
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	result := make(chan UpdateStatus, 1)
	go func() { result <- c.Check(ctx) }()
	select {
	case <-started:
	case <-ctx.Done():
		t.Fatal("request did not start")
	}
	if !c.Check(ctx).Checking {
		t.Fatal("overlapping check was not coalesced")
	}
	cancel()
	if status := <-result; status.State != "unavailable" || status.Checking {
		t.Fatal(status)
	}
}

type authorizedPackage struct {
	raw, signature []byte
	archive        string
	denied         bool
	reads          int
}

func (p *authorizedPackage) Manifest(context.Context, Info) ([]byte, []byte, error) {
	return p.raw, p.signature, nil
}
func (p *authorizedPackage) Archive(context.Context, Info, Target) (io.ReadCloser, error) {
	p.reads++
	if p.denied {
		return nil, ErrNoProAccess
	}
	return io.NopCloser(strings.NewReader(p.archive)), nil
}
func (p *authorizedPackage) sign(t *testing.T, key *ecdsa.PrivateKey, release Release) Target {
	t.Helper()
	raw, err := json.Marshal(release)
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(raw)
	sig, err := ecdsa.SignASN1(rand.Reader, key, sum[:])
	if err != nil {
		t.Fatal(err)
	}
	p.raw, p.signature = raw, []byte(base64.StdEncoding.EncodeToString(sig))
	return Target{Version: release.Version, ManifestSHA256: fmt.Sprintf("%x", sum)}
}

func editionRelease() Release {
	r := Release{Version: "v3.0.0", FromEdition: "free", Edition: "pro", Archive: "inkyla-pro-v3.0.0-linux-" + runtime.GOARCH + ".tar.gz", Size: 3, SHA256: fmt.Sprintf("%x", sha256.Sum256([]byte("pro"))),
		RollbackCompatible: true, SourceBranch: "main", Commit: strings.Repeat("a", 40), PublishedAt: time.Now(), Platform: "linux/" + runtime.GOARCH, Runtime: "node24-musl", MinVersion: "v3.0.0", MinLauncher: 3}
	r.Migrations.SQLite = []Migration{{Name: "001.sql", SHA256: strings.Repeat("1", 64)}}
	r.Migrations.Postgres = []Migration{{Name: "core/001.sql", SHA256: strings.Repeat("2", 64)}}
	return r
}

func TestSignedEditionManifest(t *testing.T) {
	key := updateTestKey(t)
	t.Setenv("KNOWLEDGE_CORE_MANAGED", "1")
	source := &authorizedPackage{}
	for _, tc := range []struct {
		name   string
		change func(*Release)
		want   string
	}{
		{"different core", func(r *Release) { r.Commit = strings.Repeat("b", 40) }, "invalid_manifest"},
		{"wrong source", func(r *Release) { r.FromEdition = "pro" }, "invalid_manifest"},
		{"wrong destination", func(r *Release) { r.Edition = "free" }, "invalid_manifest"},
		{"missing destination", func(r *Release) { r.Edition = "" }, "invalid_manifest"},
		{"wrong archive", func(r *Release) { r.Archive = "knowledge-core-v3.0.0-linux-" + runtime.GOARCH + ".tar.gz" }, "invalid_manifest"},
		{"missing SQL", func(r *Release) { r.Migrations.SQLite = nil }, "invalid_manifest"},
		{"missing Postgres", func(r *Release) { r.Migrations.Postgres = nil }, "invalid_manifest"},
		{"bad migration hash", func(r *Release) { r.Migrations.Postgres[0].SHA256 = "x" }, "invalid_manifest"},
		{"duplicate migration", func(r *Release) { r.Migrations.SQLite = append(r.Migrations.SQLite, r.Migrations.SQLite[0]) }, "invalid_manifest"},
		{"unsafe migration", func(r *Release) { r.Migrations.SQLite[0].Name = "../001.sql" }, "invalid_manifest"},
		{"legacy channel", func(r *Release) { r.MinVersion = "v2.7.0" }, "invalid_manifest"},
		{"incompatible", func(r *Release) { r.RollbackCompatible = false }, "external"},
		{"newer launcher", func(r *Release) { r.MinLauncher = 4 }, "external"},
		{"legacy launcher", func(r *Release) { r.MinLauncher = 2 }, "external"},
		{"minimum not met", func(r *Release) { r.MinVersion = "v3.1.0" }, "external"},
		{"different version", func(r *Release) {
			r.Version = "v3.1.0"
			r.Archive = "inkyla-pro-v3.1.0-linux-" + runtime.GOARCH + ".tar.gz"
		}, "external"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := editionRelease()
			tc.change(&r)
			target := source.sign(t, key, r)
			c := NewChecker()
			c.status.Current = Info{Version: "v3.0.0", Edition: "free", Commit: "aaaaaaa"}
			c.pro = source
			if got := c.Check(t.Context()); got.State != tc.want || got.Matches(target) {
				t.Fatalf("%s accepted: %+v", tc.name, got)
			}
		})
	}
	c := NewChecker()
	c.status.Current = Info{Version: "v3.0.0", Edition: "free", Commit: "aaaaaaa"}
	c.pro = source
	r := editionRelease()
	source.sign(t, key, r)
	if _, state := c.verify(source.raw, source.signature, r.Version, false); state != "invalid_manifest" {
		t.Fatal("public channel accepted a Pro archive", state)
	}
	c.launcher = true
	if _, state := c.fetch(t.Context()); state != "invalid_manifest" {
		t.Fatal("launcher trusted a truncated installation commit", state)
	}
	c.status.Current.Commit = "aaaaaaa" + strings.Repeat("b", 33)
	if _, state := c.fetch(t.Context()); state != "invalid_manifest" {
		t.Fatal("launcher trusted only the short prefix", state)
	}
	c.status.Current.Commit = r.Commit
	c.launcher = false
	t.Setenv("KNOWLEDGE_CORE_MANAGED", "0")
	if _, state := c.fetch(t.Context()); state != "external" {
		t.Fatal("unmanaged edition switch", state)
	}
	source.raw = append(source.raw, ' ')
	if _, state := c.fetch(t.Context()); state != "invalid_signature" {
		t.Fatal("modified manifest was trusted", state)
	}
	r.Edition = "free"
	r.Archive = "knowledge-core-v3.0.0-linux-" + runtime.GOARCH + ".tar.gz"
	source.sign(t, key, r)
	c.status.Current = Info{Version: "v2.7.0"}
	if _, state := c.fetch(t.Context()); state != "external" {
		t.Fatal("unsupported client queried a release source", state)
	}
	if _, state := c.verify(source.raw, source.signature, r.Version, false); state != "external" {
		t.Fatal("update crossed a major version boundary", state)
	}
}

func TestAuthorizedEditionSwitch(t *testing.T) {
	key := updateTestKey(t)
	t.Setenv("KNOWLEDGE_CORE_MANAGED", "1")
	current := Info{Version: "v3.0.0", Edition: "free", Commit: strings.Repeat("a", 40)}
	source := &authorizedPackage{archive: "pro"}
	target := source.sign(t, key, editionRelease())
	if CanStage(current, target) {
		t.Fatal("no download provider configured")
	}
	if err := RegisterProSource(source); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { registeredProSource.Store(nil) })
	if RegisterProSource(source) == nil {
		t.Fatal("replaced trusted provider")
	}
	if !CanStage(current, target) {
		t.Fatal("cannot stage eligible edition switch")
	}
	for _, from := range []Info{{Version: "v3.0.0", Edition: "pro"}, {Version: "v3.0.0"}, {Version: "v2.7.0", Edition: "free"}, {Version: "v3.1.0", Edition: "free"}} {
		if CanStage(from, target) {
			t.Fatal("invalid installation state", from)
		}
	}
	c := NewChecker()
	c.status.Current = current
	got := c.Check(t.Context())
	if runtime.GOOS != "linux" || (runtime.GOARCH != "amd64" && runtime.GOARCH != "arm64") {
		if got.State != "external" || got.Matches(target) {
			t.Fatal("unsupported platform", got)
		}
		return
	}
	if !got.Matches(target) {
		t.Fatal("missing authorized switch", got)
	}
	download := func(want Target) bool {
		f, err := os.CreateTemp(t.TempDir(), "candidate-")
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		var received, total int64
		release, err := DownloadWithProgress(t.Context(), current, want, f, func(n, size int64) {
			if n < received || size <= 0 {
				t.Fatal("invalid progress")
			}
			received, total = n, size
		})
		if err == nil && (received != release.Size || total != release.Size) {
			t.Fatal("incomplete progress")
		}
		if err != nil {
			return false
		}
		b, err := os.ReadFile(f.Name())
		if err != nil || string(b) != "pro" || release.Edition != "pro" {
			t.Fatal("wrong archive", err)
		}
		return true
	}
	stale := target
	stale.ManifestSHA256 = strings.Repeat("0", 64)
	if download(stale) || source.reads != 0 {
		t.Fatal("stale manifest reached the archive provider")
	}
	source.denied = true
	if download(target) || source.reads != 1 {
		t.Fatal("did not recheck authorization")
	}
	source.denied = false
	source.archive = "bad"
	if download(target) {
		t.Fatal("tampered archive accepted")
	}
	source.archive = "pro"
	if !download(target) {
		t.Fatal("confirmed archive unavailable")
	}
}

func TestPublicUpdateChannel(t *testing.T) {
	key := updateTestKey(t)
	pkg := &authorizedPackage{}
	r := editionRelease()
	r.Edition = "free"
	r.Version = "v3.1.0"
	r.Archive = "knowledge-core-v3.1.0-linux-" + runtime.GOARCH + ".tar.gz"
	target := pkg.sign(t, key, r)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		switch req.URL.Path {
		case "/repos/HappyLadySauceM/inkyla/releases/latest":
			fmt.Fprint(w, `{"tag_name":"v3.1.0"}`)
		case "/HappyLadySauceM/inkyla/releases/download/v3.1.0/" + manifestName() + ".json":
			w.Write(pkg.raw)
		case "/HappyLadySauceM/inkyla/releases/download/v3.1.0/" + manifestName() + ".sig":
			w.Write(pkg.signature)
		case "/HappyLadySauceM/inkyla/releases/download/v3.1.0/" + r.Archive:
			fmt.Fprint(w, "pro")
		default:
			t.Errorf("unexpected path %s", req.URL.Path)
			http.NotFound(w, req)
		}
	}))
	defer srv.Close()
	c := NewChecker()
	c.status.Current = Info{Version: "v3.0.0", Edition: "free"}
	c.client.Transport = localTransport{srv}
	f, err := os.CreateTemp(t.TempDir(), "download-")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	_, err = c.download(t.Context(), target, f, nil)
	if runtime.GOOS == "linux" && (runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64") {
		if err != nil {
			t.Fatal(err)
		}
	} else if c.Status().State != "external" {
		t.Fatal(c.Status())
	}
}

func TestMajorUpdateBoundary(t *testing.T) {
	for _, pair := range [][2]string{{"v4.0.0", "v4.0.1"}, {"v10.0.0", "v10.1.0"}} {
		if !CanAdvance(pair[0], pair[1]) {
			t.Fatal(pair)
		}
	}
	for _, pair := range [][2]string{{"v3.2.0", "v4.0.0"}, {"v4.0.0", "v5.0.0"}, {"v4.1.0", "v4.0.0"}, {"v2.0.0", "v2.0.1"}} {
		if CanAdvance(pair[0], pair[1]) {
			t.Fatal(pair)
		}
	}
}

func TestSignedMajorTransition(t *testing.T) {
	key := updateTestKey(t)
	source := &authorizedPackage{}
	t.Setenv("KNOWLEDGE_CORE_MANAGED", "1")
	t.Setenv("INKYLA_MAJOR_UPGRADE", "1")
	for _, edition := range []string{"free", "pro"} {
		for _, pair := range [][2]string{{"v3.2.1", "v4.0.1"}, {"v9.5.0", "v10.0.0"}} {
			current, target := pair[0], pair[1]
			r := editionRelease()
			r.Edition, r.FromEdition = edition, edition
			r.Version, r.MinVersion, r.UpgradeFrom = target, strings.Split(target, ".")[0]+".0.0", current
			prefix := "knowledge-core-"
			if edition == "pro" {
				prefix = "inkyla-pro-"
			}
			r.Archive = prefix + target + "-linux-" + runtime.GOARCH + ".tar.gz"
			c := NewChecker()
			c.status.Current = Info{Version: current, Edition: edition}
			c.status.Combined = true
			check := func(r Release, want string) {
				t.Helper()
				source.sign(t, key, r)
				if _, state := c.verify(source.raw, source.signature, target, edition == "pro"); state != want {
					t.Fatalf("%s %s -> %s: %s want %s", edition, current, target, state, want)
				}
			}
			want := "external"
			if runtime.GOOS == "linux" && (runtime.GOARCH == "arm64" || runtime.GOARCH == "amd64") {
				want = "available"
			}
			if !r.AllowsUpgrade(current) {
				t.Fatal(pair)
			}
			check(r, want)
			t.Setenv("INKYLA_MAJOR_UPGRADE", "")
			check(r, "external")
			c.launcher = true
			check(r, want)
			c.launcher = false
			t.Setenv("INKYLA_MAJOR_UPGRADE", "1")
			source.raw = append(source.raw, ' ')
			if _, state := c.verify(source.raw, source.signature, target, edition == "pro"); state != "invalid_signature" {
				t.Fatal(state)
			}
			bad := r
			bad.UpgradeFrom = ""
			bad.MinVersion = current
			check(bad, "invalid_manifest")
			bad.MinVersion = target
			check(bad, "external")
			bad = r
			bad.UpgradeFrom = "v3.2.0"
			if current == "v3.2.1" {
				check(bad, "external")
			} else {
				check(bad, "invalid_manifest")
			}
			bad = r
			bad.MinLauncher++
			check(bad, "external")
			bad = r
			bad.FromEdition = "other"
			check(bad, "invalid_manifest")
		}
	}
	for _, pair := range [][2]string{{"v2.9.1", "v3.0.0"}, {"v4.0.0", "v6.0.0"}, {"v4.0.0", "v3.9.0"}, {"v4.0.0", "v5.0.0-rc.1"}, {"v4.0.0-rc.1", "v5.0.0"}, {"v4.0.0", "v05.0.0"}} {
		if adjacentMajor(pair[0], pair[1]) {
			t.Fatal(pair)
		}
	}
}

func TestBridgeRequiresExactImageAndBinding(t *testing.T) {
	key := updateTestKey(t)
	old := Version
	Version = "v3.2.1"
	t.Cleanup(func() { Version = old })
	source := &authorizedPackage{}
	if err := RegisterProSource(source); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { registeredProSource.Store(nil) })
	r := editionRelease()
	r.FromEdition = "pro"
	r.RollbackCompatible = false
	r.Version = Version
	r.Archive = "inkyla-pro-" + Version + "-linux-" + runtime.GOARCH + ".tar.gz"
	target := source.sign(t, key, r)
	current := Info{Version: "v3.2.0", Edition: "pro"}
	if got, err := BridgeTarget(t.Context(), current, r.Commit); runtime.GOOS == "linux" && (runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64") && (err != nil || got != target) {
		t.Fatal(got, err)
	}
	if _, err := BridgeTarget(t.Context(), current, strings.Repeat("b", 40)); err == nil {
		t.Fatal("wrong image accepted")
	}
	for _, other := range []Info{{Version: "v3.2.0", Edition: "free"}, {Version: "v3.1.0", Edition: "pro"}, {Version: "v4.0.0", Edition: "pro"}} {
		if _, err := BridgeTarget(t.Context(), other, r.Commit); err == nil {
			t.Fatal(other)
		}
	}
	source.raw = append(source.raw, ' ')
	if _, err := BridgeTarget(t.Context(), current, r.Commit); err == nil {
		t.Fatal("modified bridge accepted")
	}
}
