package version

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"runtime"
	"strings"
	"time"
)

// LicenseEndpoint and LicensePublicKey are build-time pins. Only unpinned builds use deployment settings.
// LicenseEndpoint 和 LicensePublicKey 可由构建固定，仅未固定的构建读取部署配置。
var LicenseEndpoint, LicensePublicKey string

var (
	ErrProInactive    = errors.New("license is not active")
	ErrProCode        = errors.New("invalid activation code")
	ErrProConflict    = errors.New("license bound to another instance")
	ErrProUnavailable = errors.New("Pro delivery unavailable")
	ErrProManifest    = errors.New("untrusted Pro release")
	ErrProBinding     = errors.New("invalid local binding")
)

// ProDownloadsReady reports whether a launcher has a configured private release source.
// ProDownloadsReady 报告启动器是否已配置私有发行来源。
func ProDownloadsReady() bool { return registeredProSource.Load() != nil }

// ProClient exchanges a site code and fetches private releases. It never grants feature access.
// ProClient 兑换站点激活码并下载私有发行包，不负责授予功能权益。
type ProClient struct {
	base string
	pub  ed25519.PublicKey
	path string
	key  func() ([]byte, error)
	http *http.Client
}

// LicenseIssuer validates the same issuer settings for activation, download and subsequent refresh.
// LicenseIssuer 统一校验激活、下载与后续刷新所使用的签发器配置。
func LicenseIssuer() (string, ed25519.PublicKey, error) {
	base, encoded := LicenseEndpoint, LicensePublicKey
	if base == "" && encoded == "" {
		base, encoded = os.Getenv("KNOWLEDGE_CORE_LICENSE_URL"), os.Getenv("KNOWLEDGE_CORE_LICENSE_PUBLIC_KEY")
	}
	if base == "" && encoded == "" {
		return "", nil, nil
	}
	u, err := url.Parse(base)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" ||
		(u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "::1"))) {
		return "", nil, ErrProUnavailable
	}
	pub, err := base64.RawURLEncoding.Strict().DecodeString(encoded)
	if err != nil || len(pub) != ed25519.PublicKeySize {
		return "", nil, ErrProUnavailable
	}
	return strings.TrimRight(base, "/"), pub, nil
}

// NewProClient returns nil without a trusted issuer. The launcher reads the active site's key lazily.
// NewProClient 缺少可信签发器时返回 nil，启动器按需读取当前站点密钥。
func NewProClient(path string, key func() ([]byte, error)) *ProClient {
	base, pub, err := LicenseIssuer()
	if err != nil || base == "" || key == nil {
		return nil
	}
	return &ProClient{
		base: base, pub: pub, path: path, key: key,
		http: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}
}

func (p *ProClient) post(ctx context.Context, path string, payload any, secret, request string) (*http.Response, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, ErrProUnavailable
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.base+path, bytes.NewReader(raw))
	if err != nil {
		return nil, ErrProUnavailable
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept-Encoding", "identity")
	if request != "" {
		req.Header.Set("Idempotency-Key", request)
	}
	if secret != "" {
		req.Header.Set("Authorization", "Bearer "+secret)
	}
	res, err := p.http.Do(req)
	if err != nil {
		return nil, ErrProUnavailable
	}
	return res, nil
}

type proRequest struct {
	Bridge     string `json:"bridge,omitempty"`
	Product    string `json:"product"`
	ID         string `json:"license_id"`
	Instance   string `json:"instance_id"`
	Generation int64  `json:"binding_generation"`
	From       string `json:"from_edition"`
	Version    string `json:"version,omitempty"`
	OS         string `json:"os"`
	Arch       string `json:"arch"`
	Digest     string `json:"manifest_sha256,omitempty"`
}

func (p *ProClient) read(ctx context.Context, current Info, target *Target) (*http.Response, error) {
	state, claims, err := p.load()
	if err != nil {
		return nil, err
	}
	if !claims.active() {
		return nil, ErrNoProAccess
	}
	path := "/v2/pro/manifest"
	req := proRequest{
		Product: "knowledge-core", ID: claims.ID, Instance: state.Instance, Generation: claims.Generation,
		From: current.Edition, OS: "linux", Arch: runtime.GOARCH,
	}
	if current.Edition == "free" {
		req.Version = current.Version
	} else if current.Edition == "pro" && BridgeImage(current.Version, Version) {
		req.Bridge = Version
	}
	if target != nil {
		path = "/v2/pro/download"
		req.Version, req.Digest = target.Version, target.ManifestSHA256
	}
	res, err := p.post(ctx, path, req, state.Refresh, "")
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		switch res.StatusCode {
		case 401, 403, 410:
			return nil, ErrNoProAccess
		default:
			return nil, ErrProUnavailable
		}
	}
	return res, nil
}

// Manifest authenticates each request and leaves signature verification to the release checker.
// Manifest 每次重新认证，发行签名由更新检查器统一校验。
func (p *ProClient) Manifest(ctx context.Context, current Info) ([]byte, []byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	res, err := p.read(ctx, current, nil)
	if err != nil {
		return nil, nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, (64<<10)+1))
	if err != nil || len(raw) > 64<<10 {
		return nil, nil, ErrProManifest
	}
	return raw, []byte(res.Header.Get("X-Inkyla-Signature")), nil
}

// Archive requires the selected signed manifest digest as well as the current binding.
// Archive 下载时同时提交已选签名清单的摘要和当前绑定。
func (p *ProClient) Archive(ctx context.Context, current Info, target Target) (io.ReadCloser, error) {
	if !digestPattern.MatchString(target.ManifestSHA256) || !stableVersion.MatchString(target.Version) {
		return nil, ErrProManifest
	}
	res, err := p.read(ctx, current, &target)
	if err != nil {
		return nil, err
	}
	return res.Body, nil
}

// NewSiteChecker keeps ordinary Free updates independent of any pending edition switch.
// NewSiteChecker 让普通 Free 更新与尚未完成的换版任务相互独立。
func NewSiteChecker(p *ProClient) *Checker {
	c := NewChecker()
	if c.status.Current.Edition == "pro" && p != nil {
		c.pro = p
	}
	return c
}

// SupportsProSwitch checks deployment prerequisites before consuming an activation code.
// SupportsProSwitch 在消耗激活码之前检查部署前提。
func (c *Checker) SupportsProSwitch() bool {
	s := c.Status()
	return c.key != nil && c.client != nil && s.Combined && s.Current.Edition == "free" &&
		(shortCommitPattern.MatchString(s.Current.Commit) || commitPattern.MatchString(s.Current.Commit)) &&
		SupportedBuild(s.Current.Version) && stableVersion.MatchString(s.Current.Version) &&
		runtime.GOOS == "linux" && (runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64") && os.Getenv("KNOWLEDGE_CORE_MANAGED") == "1"
}

// PreparePro binds once and verifies a fresh same-version target without changing the public update cache.
// PreparePro 完成绑定后重新验证同版目标，不改写普通更新缓存。
func (c *Checker) PreparePro(ctx context.Context, p *ProClient, code string) (Target, error) {
	if p == nil || !c.SupportsProSwitch() {
		return Target{}, ErrProUnavailable
	}
	current := c.Status().Current
	if err := p.bind(ctx, current, strings.TrimSpace(code)); err != nil {
		return Target{}, err
	}
	raw, sig, err := p.Manifest(ctx, current)
	if err != nil {
		return Target{}, err
	}
	check := Checker{key: c.key, pro: p, status: UpdateStatus{Current: current, Combined: true}}
	r, state := check.verify(raw, sig, "", true)
	if r == nil || state != "available" {
		return Target{}, ErrProManifest
	}
	return Target{Version: r.Version, ManifestSHA256: r.ManifestSHA256}, nil
}
