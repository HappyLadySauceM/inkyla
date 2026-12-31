package version

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	jose "github.com/go-jose/go-jose/v4"
)

func TestFreeBindingAndAuthorizedDownload(t *testing.T) {
	key := updateTestKey(t)
	t.Setenv("KNOWLEDGE_CORE_MANAGED", "1")
	pkg := &authorizedPackage{}
	target := pkg.sign(t, key, editionRelease())
	current := Info{Version: target.Version, Edition: "free", Commit: strings.Repeat("a", 40)}
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.EdDSA, Key: priv}, (&jose.SignerOptions{}).WithHeader("kid", "kc1"))
	if err != nil {
		t.Fatal(err)
	}
	const secret = "synthetic-refresh-credential"
	const code = "KC-ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	var calls, redirects, downloadStatus, activationStatus, refreshStatus atomic.Int32
	var firstKey, firstSite atomic.Value
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.RawQuery != "" {
			t.Error("invalid issuer request")
		}
		if r.URL.Path == "/v2/activations" {
			var req exchangeRequest
			if json.NewDecoder(r.Body).Decode(&req) != nil || req.Product != "knowledge-core" || len(req.Instance) != 26 || req.Version != current.Version || r.Header.Get("Authorization") != "" {
				t.Error("bad code exchange")
			}
			if status := activationStatus.Load(); status != 0 {
				w.WriteHeader(int(status))
				return
			}
			n := calls.Add(1)
			token := r.Header.Get("Idempotency-Key")
			switch n {
			case 1:
				firstKey.Store(token)
				firstSite.Store(req.Instance)
				w.WriteHeader(503)
				return
			case 2:
				if len(token) < 20 || token != firstKey.Load() || req.Instance != firstSite.Load() || req.Code != code {
					t.Error("ambiguous exchange not retried with same key and site")
				}
			default:
				if token == firstKey.Load() || req.Instance != firstSite.Load() {
					t.Error("new code did not retain site and rotate idempotency key")
				}
			}
			now := time.Now().Unix()
			raw, _ := json.Marshal(bindingClaims{Schema: 1, Issuer: "knowledge-license", Product: "knowledge-core", Instance: req.Instance, ID: "site", Generation: int64(n), Revision: 1, Issued: now, Start: now, End: now + 600, Until: now + 600})
			signed, err := signer.Sign(raw)
			if err != nil {
				t.Error(err)
				return
			}
			value, err := signed.CompactSerialize()
			if err != nil {
				t.Error(err)
				return
			}
			_ = json.NewEncoder(w).Encode(exchangeResponse{Token: value, Refresh: secret})
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+secret {
			t.Error("missing current credential")
		}
		if r.URL.Path == "/v2/activations/refresh" {
			w.WriteHeader(int(refreshStatus.Load()))
			return
		}
		var req proRequest
		dec := json.NewDecoder(r.Body)
		dec.DisallowUnknownFields()
		if dec.Decode(&req) != nil || req.Product != "knowledge-core" || req.Instance != firstSite.Load() || req.Generation != 2 || req.ID != "site" || req.OS != "linux" || req.Arch != runtime.GOARCH {
			t.Error("invalid private download identity")
		}
		switch r.URL.Path {
		case "/v2/pro/manifest":
			if req.From == "free" && req.Version != current.Version || req.From == "pro" && req.Version != "" || req.Digest != "" {
				t.Error("wrong manifest selection")
			}
			w.Header().Set("X-Inkyla-Signature", string(pkg.signature))
			_, _ = w.Write(pkg.raw)
		case "/v2/pro/download":
			if req.Digest != target.ManifestSHA256 || req.Version != target.Version || req.From != "free" {
				t.Error("download was not bound to signed target")
			}
			if status := downloadStatus.Load(); status != 0 {
				if status == 307 {
					w.Header().Set("Location", "/leak")
				}
				w.WriteHeader(int(status))
				return
			}
			_, _ = io.WriteString(w, "pro")
		default:
			redirects.Add(1)
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	t.Setenv("KNOWLEDGE_CORE_LICENSE_URL", server.URL)
	t.Setenv("KNOWLEDGE_CORE_LICENSE_PUBLIC_KEY", base64.RawURLEncoding.EncodeToString(pub))
	path := filepath.Join(t.TempDir(), "site.db.license")
	readKey := func() ([]byte, error) { return bytes.Repeat([]byte{4}, 32), nil }
	p := NewProClient(path, readKey)
	ctx := t.Context()
	if _, _, err := p.Manifest(ctx, current); !errors.Is(err, ErrNoProAccess) {
		t.Fatal("unbound site could request manifest", err)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("read created binding file")
	}
	for status, want := range map[int32]error{401: ErrProCode, 403: ErrProInactive, 409: ErrProConflict} {
		activationStatus.Store(status)
		if err := p.bind(ctx, current, code); !errors.Is(err, want) {
			t.Fatal(status, err)
		}
		if st, _, err := p.load(); err != nil || st.Pending != "" {
			t.Fatal("pending activation after rejection", err)
		}
	}
	activationStatus.Store(0)
	if !errors.Is(p.bind(ctx, current, code), ErrProUnavailable) {
		t.Fatal("accepted interrupted activation")
	}
	p = NewProClient(path, readKey)
	if err := p.bind(ctx, current, code); err != nil {
		t.Fatal(err)
	}
	encrypted, err := os.ReadFile(path)
	info, statErr := os.Stat(path)
	if err != nil || statErr != nil || info.Mode().Perm() != 0600 || bytes.Contains(encrypted, []byte(secret)) || bytes.Contains(encrypted, []byte(code)) {
		t.Fatal("unsafe binding storage")
	}
	if bound, err := p.Bound(); !bound || err != nil {
		t.Fatal("missing binding", err)
	}
	if err := p.bind(ctx, current, ""); err != nil || calls.Load() != 2 {
		t.Fatal("retry consumed another code", err)
	}
	launcher := NewProClient(path, readKey)
	if _, _, err := launcher.Manifest(ctx, Info{Version: current.Version, Edition: "pro"}); err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS == "linux" && (runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64") {
		c := NewSiteChecker(p)
		c.status.Current = current
		c.status.Current.Commit = current.Commit[:7]
		got, err := c.PreparePro(ctx, p, "")
		if err != nil || got != target || c.Status().Latest != nil {
			t.Fatal("failed same-version selection", err)
		}
		if err := RegisterProSource(launcher); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { registeredProSource.Store(nil) })
		f, err := os.CreateTemp(t.TempDir(), "package")
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if _, err = DownloadFor(ctx, current, got, f); err != nil {
			t.Fatal(err)
		}
	} else {
		body, err := launcher.Archive(ctx, current, target)
		if err != nil {
			t.Fatal(err)
		}
		body.Close()
	}
	for _, status := range []int32{307, 401, 403, 409, 410, 503} {
		downloadStatus.Store(status)
		if _, err := launcher.Archive(ctx, current, target); err == nil {
			t.Fatal("accepted denied download", status)
		}
	}
	after, err := os.ReadFile(path)
	if err != nil || redirects.Load() != 0 || !bytes.Equal(after, encrypted) {
		t.Fatal("redirect followed or state changed during read-only requests")
	}
	refreshStatus.Store(503)
	if !errors.Is(p.bind(ctx, current, code), ErrProUnavailable) || calls.Load() != 2 {
		t.Fatal("ambiguous refresh replaced existing binding")
	}
	refreshStatus.Store(410)
	if err := p.bind(ctx, current, "KC-"+strings.Repeat("B", 26)); err != nil || calls.Load() != 3 {
		t.Fatal("cannot replace revoked binding", err)
	}
	if _, cl, err := p.load(); err != nil || cl.Generation != 3 {
		t.Fatal("new binding not installed", err)
	}
}

func TestProTrustAndLocalState(t *testing.T) {
	t.Setenv("KNOWLEDGE_CORE_LICENSE_PUBLIC_KEY", base64.RawURLEncoding.EncodeToString(make([]byte, 32)))
	path := filepath.Join(t.TempDir(), "state")
	key := func() ([]byte, error) { return make([]byte, 32), nil }
	for _, url := range []string{"", "http://example.com", "https://user@example.com", "https://example.com?a=b", "https://example.com#x"} {
		t.Setenv("KNOWLEDGE_CORE_LICENSE_URL", url)
		if NewProClient(path, key) != nil {
			t.Fatalf("unsafe issuer %q", url)
		}
	}
	t.Setenv("KNOWLEDGE_CORE_LICENSE_URL", "https://issuer.example")
	p := NewProClient(path, key)
	state := bindingState{Instance: rand.Text(), Pending: rand.Text()}
	if err := p.save(state); err != nil {
		t.Fatal(err)
	}
	link := path + ".symlink"
	if err := os.Symlink(path, link); err != nil {
		t.Fatal(err)
	}
	if _, err := NewProClient(link, key).Bound(); !errors.Is(err, ErrProBinding) {
		t.Fatal("followed state symlink")
	}
	if err := os.Chmod(path, 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Bound(); !errors.Is(err, ErrProBinding) {
		t.Fatal("accepted unsafe permissions")
	}
	if err := os.Chmod(path, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("invalid"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Bound(); !errors.Is(err, ErrProBinding) {
		t.Fatal("accepted damaged state")
	}
}
