package version

import (
	"context"
	"crypto/ecdsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"io/fs"
	"math/rand/v2"
	"net/http"
	"os"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/mod/semver"
)

// Keep the original filenames for deployed amd64 launchers.
// 保留已部署的 amd64 启动器使用的清单文件名。
func manifestName() string {
	if runtime.GOARCH == "arm64" {
		return "manifest-arm64"
	}
	return "manifest"
}

const releaseKey = "/opt/knowledge-core/seed/release.pub"

const releaseRepository = "HappyLadySauceM/inkyla"
const releaseAssets = "https://github.com/" + releaseRepository + "/releases/download/"

var stableVersion = regexp.MustCompile(`^v[0-9]+\.[0-9]+\.[0-9]+$`)
var digestPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)
var shortCommitPattern = regexp.MustCompile(`^[a-f0-9]{7}$`)
var commitPattern = regexp.MustCompile(`^[a-f0-9]{40}$`)

// Migration identifies one signed SQL file relative to its database directory.
// Migration 记录一份已签名 SQL 文件的数据库目录相对路径与摘要。
type Migration struct {
	Name   string `json:"name"`
	SHA256 string `json:"sha256"`
}

// Release contains signed metadata for a single stable archive.
// Release 保存单个稳定发行包的已签名元数据。
type Release struct {
	FromEdition        string `json:"from_edition,omitempty"`
	Edition            string `json:"edition,omitempty"`
	ManifestSHA256     string `json:"manifest_sha256"`
	RollbackCompatible bool   `json:"rollback_compatible"`
	Migrations         struct {
		SQLite   []Migration `json:"sqlite"`
		Postgres []Migration `json:"postgres,omitempty"`
	} `json:"migrations"`
	SourceBranch string    `json:"source_branch"`
	Version      string    `json:"version"`
	Commit       string    `json:"commit"`
	PublishedAt  time.Time `json:"published_at"`
	Notes        string    `json:"notes"`
	Platform     string    `json:"platform"`
	Runtime      string    `json:"runtime"`
	MinLauncher  int       `json:"min_launcher"`
	MinVersion   string    `json:"min_version"`
	UpgradeFrom  string    `json:"upgrade_from,omitempty"`
	Archive      string    `json:"archive"`
	Size         int64     `json:"size"`
	SHA256       string    `json:"sha256"`
}

// UpdateStatus keeps the last trusted release separate from the latest attempt.
// UpdateStatus 将最近一次可信结果与本次检查状态分开保存。
type UpdateStatus struct {
	Current    Info       `json:"current"`
	State      string     `json:"state"`
	Checking   bool       `json:"checking"`
	CheckedAt  *time.Time `json:"checked_at,omitempty"`
	VerifiedAt *time.Time `json:"verified_at,omitempty"`
	Latest     *Release   `json:"latest,omitempty"`
	Managed    bool       `json:"managed"`
	Jobs       []Job      `json:"jobs,omitempty"`
	Combined   bool       `json:"combined"`
}

// ProSource authorizes both reads independently. No credential is sent to the public release host.
// ProSource 对两次读取分别授权。公开发行站点不会收到下载凭据。
type ProSource interface {
	Manifest(ctx context.Context, current Info) (raw, signatureBase64 []byte, err error)
	Archive(ctx context.Context, current Info, target Target) (io.ReadCloser, error)
}

// ErrNoProAccess keeps ordinary Free updates available without granting a package switch.
// ErrNoProAccess 允许继续检查普通免费版更新，不授予商业换包权限。
var ErrNoProAccess = errors.New("Pro downloads not authorized")

var registeredProSource atomic.Pointer[ProSource]

// RegisterProSource installs one trusted provider during startup, before creating any checkers.
// RegisterProSource 在创建检查器之前注册一次可信下载服务。
func RegisterProSource(source ProSource) error {
	if source == nil || !registeredProSource.CompareAndSwap(nil, &source) {
		return errors.New("missing or duplicate Pro source")
	}
	return nil
}

// Checker shares one bounded check between the scheduler and administrator.
// Checker 供定时任务与站主共用，限制同一时间仅运行一次检查。
type Checker struct {
	mu       sync.Mutex
	status   UpdateStatus
	key      *ecdsa.PublicKey
	client   *http.Client
	pro      ProSource
	launcher bool
}

// NewChecker loads only deployment-provided settings. Missing trust roots disable networking.
// NewChecker 仅读取部署配置，缺少信任公钥时关闭联网。
func NewChecker() *Checker {
	c := &Checker{status: UpdateStatus{
		Current:  Current(),
		State:    "unchecked",
		Combined: os.Getenv("KNOWLEDGE_CORE_COMBINED") == "1",
	}}
	if source := registeredProSource.Load(); source != nil {
		c.pro = *source
	}
	if strings.EqualFold(os.Getenv("KNOWLEDGE_CORE_UPDATE_CHECK"), "false") {
		c.status.State = "disabled"
		return c
	}
	path := os.Getenv("KNOWLEDGE_CORE_UPDATE_PUBLIC_KEY")
	if path == "" {
		path = releaseKey
	}
	data, err := os.ReadFile(path)
	block, _ := pem.Decode(data)
	if err == nil && block != nil {
		parsed, _ := x509.ParsePKIXPublicKey(block.Bytes)
		c.key, _ = parsed.(*ecdsa.PublicKey)
	}
	if c.key == nil {
		c.status.State = "missing_key"
		return c
	}
	c.client = &http.Client{CheckRedirect: func(req *http.Request, via []*http.Request) error {
		u := req.URL
		if len(via) != 1 || via[0].URL.Host != "github.com" || u.Scheme != "https" || u.Host != "release-assets.githubusercontent.com" || u.User != nil {
			return http.ErrUseLastResponse
		}
		return nil
	}}
	return c
}

// Status returns a snapshot without triggering network access.
// Status 返回当前快照，不触发网络访问。
func (c *Checker) Status() UpdateStatus {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.status
}

// Check refreshes metadata at most once per minute, keeping the last valid result on failure.
// Check 每分钟最多刷新一次，失败时保留上一次有效结果。
func (c *Checker) Check(ctx context.Context) UpdateStatus {
	c.mu.Lock()
	if c.client == nil || c.status.Checking || (c.status.CheckedAt != nil && time.Since(*c.status.CheckedAt) < time.Minute) {
		defer c.mu.Unlock()
		return c.status
	}
	c.status.Checking = true
	c.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	release, state := c.fetch(ctx)

	now := time.Now().UTC()
	c.mu.Lock()
	defer c.mu.Unlock()
	c.status.Checking = false
	c.status.CheckedAt = &now
	c.status.State = state
	if release != nil {
		c.status.Latest = release
		c.status.VerifiedAt = &now
	}
	return c.status
}

func (c *Checker) read(ctx context.Context, endpoint string) ([]byte, int) {
	data, code := c.readOnce(ctx, endpoint)
	if ctx.Err() == nil && (code == 0 || code >= 500) {
		return c.readOnce(ctx, endpoint)
	}
	return data, code
}

func (c *Checker) readOnce(ctx context.Context, endpoint string) ([]byte, int) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, 0
	}
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, 0
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, resp.StatusCode
	}
	const limit = 64 << 10
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(b) > limit {
		return nil, 0
	}
	return b, resp.StatusCode
}

func (c *Checker) fetch(ctx context.Context) (*Release, string) {
	current := c.status.Current
	if !SupportedBuild(current.Version) {
		return nil, "external"
	}
	if c.pro != nil {
		raw, sig, err := c.pro.Manifest(ctx, current)
		if err == nil {
			return c.verify(raw, sig, "", true)
		}
		if !errors.Is(err, ErrNoProAccess) {
			return nil, "unavailable"
		}
		if c.launcher {
			return nil, "no_pro_access"
		}
	}
	if current.Edition != "free" {
		return nil, "no_pro_access"
	}
	source, code := c.read(ctx, "https://api.github.com/repos/"+releaseRepository+"/releases/latest")
	if code == 404 {
		return nil, "no_release"
	}
	if code != 200 {
		return nil, "unavailable"
	}
	var latest struct {
		Tag        string `json:"tag_name"`
		Draft      bool   `json:"draft"`
		Prerelease bool   `json:"prerelease"`
	}
	if json.Unmarshal(source, &latest) != nil || latest.Draft || latest.Prerelease {
		return nil, "invalid_manifest"
	}
	target := latest.Tag
	if !stableVersion.MatchString(target) || !SupportedBuild(target) {
		return nil, "invalid_manifest"
	}
	base := releaseAssets + target + "/"
	raw, code := c.read(ctx, base+manifestName()+".json")
	if code == 404 {
		return nil, "no_manifest"
	}
	if code != 200 {
		return nil, "unavailable"
	}
	data, code := c.read(ctx, base+manifestName()+".sig")
	if code != 200 {
		return nil, "unavailable"
	}
	return c.verify(raw, data, target, false)
}

func validMigrations(items []Migration) bool {
	seen := map[string]bool{}
	for _, item := range items {
		if !fs.ValidPath(item.Name) || !strings.HasSuffix(item.Name, ".sql") || !digestPattern.MatchString(item.SHA256) || seen[item.Name] {
			return false
		}
		seen[item.Name] = true
	}
	return len(items) > 0
}

// SupportedBuild checks the minimum supported product generation independently of the launcher protocol.
// SupportedBuild 将受支持的产品版本与启动器协议分开判断。
func SupportedBuild(v string) bool {
	return semver.Compare(semver.Major(v), "v3") >= 0
}

// CanAdvance allows only newer stable releases within the supported major version.
// CanAdvance 只允许更新到同一主版本内更高的稳定版。
func CanAdvance(current, target string) bool {
	return SupportedBuild(current) && semver.Major(target) == semver.Major(current) &&
		stableVersion.MatchString(target) && semver.Compare(target, current) > 0
}

// adjacentMajor only identifies candidates. Installation requires an explicit signed source version.
// adjacentMajor 仅识别候选版本，安装仍需签名清单明确指定来源版本。
func adjacentMajor(current, target string) bool {
	if !SupportedBuild(current) || !stableVersion.MatchString(current) || !stableVersion.MatchString(target) || !semver.IsValid(target) {
		return false
	}
	major, err := strconv.ParseUint(semver.Major(current)[1:], 10, 32)
	return err == nil && semver.Major(target) == "v"+strconv.FormatUint(major+1, 10)
}

// AllowsUpgrade binds an adjacent major transition to a single tested source release.
// AllowsUpgrade 将相邻主版本升级限定到经过测试的确切来源版本。
func (r Release) AllowsUpgrade(current string) bool {
	return CanAdvance(current, r.Version) || (adjacentMajor(current, r.Version) && r.UpgradeFrom == current && r.validMinimum())
}

func (r Release) validMinimum() bool {
	if r.UpgradeFrom == "" {
		return semver.Major(r.MinVersion) == semver.Major(r.Version)
	}
	// The same-major floor remains readable by older clients. Only a separate signed exact source authorizes a major jump.
	// 同主版本最低版本保留旧客户端兼容性，只有另行签名指定的确切来源才能跨主版本。
	return r.MinVersion == semver.Major(r.Version)+".0.0" && adjacentMajor(r.UpgradeFrom, r.Version) && r.FromEdition == r.Edition
}

// CanStage checks the active build before the launcher records a job. The signed manifest remains mandatory.
// CanStage 在启动器记录任务前核对正在运行的版本，后续仍须独立验证签名清单。
func CanStage(current Info, target Target) bool {
	if !digestPattern.MatchString(target.ManifestSHA256) || (current.Edition != "free" && current.Edition != "pro") {
		return false
	}
	if current.Version != target.Version {
		return (CanAdvance(current.Version, target.Version) || adjacentMajor(current.Version, target.Version)) && (current.Edition != "pro" || registeredProSource.Load() != nil)
	}
	return current.Edition == "free" && SupportedBuild(current.Version) && stableVersion.MatchString(current.Version) && registeredProSource.Load() != nil
}

func (c *Checker) verify(raw, data []byte, target string, pro bool) (*Release, string) {
	if len(raw) > 64<<10 || len(data) > 64<<10 || c.key == nil {
		return nil, "invalid_manifest"
	}
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(data)))
	sum := sha256.Sum256(raw)
	if err != nil || !ecdsa.VerifyASN1(c.key, sum[:], sig) {
		return nil, "invalid_signature"
	}
	var r Release
	if json.Unmarshal(raw, &r) != nil || r.SourceBranch != "main" || !stableVersion.MatchString(r.Version) || !SupportedBuild(r.Version) || (!pro && r.Version != target) ||
		!commitPattern.MatchString(r.Commit) || r.PublishedAt.IsZero() || !stableVersion.MatchString(r.MinVersion) || !r.validMinimum() || r.MinLauncher < 1 ||
		r.Size <= 0 || r.Size >= 2<<30 || !digestPattern.MatchString(r.SHA256) ||
		r.Runtime == "" || (runtime.GOARCH != "amd64" && runtime.GOARCH != "arm64") || r.Platform != "linux/"+runtime.GOARCH {
		return nil, "invalid_manifest"
	}
	current := c.status.Current
	archive := "knowledge-core-" + r.Version + "-linux-" + runtime.GOARCH + ".tar.gz"
	if pro {
		archive = "inkyla-pro-" + r.Version + "-linux-" + runtime.GOARCH + ".tar.gz"
	}
	if r.Archive != archive {
		return nil, "invalid_manifest"
	}
	r.ManifestSHA256 = hex.EncodeToString(sum[:])
	if semver.Major(current.Version) != semver.Major(r.Version) && (!r.AllowsUpgrade(current.Version) ||
		(!c.launcher && (os.Getenv("KNOWLEDGE_CORE_MANAGED") != "1" || os.Getenv("INKYLA_MAJOR_UPGRADE") != "1"))) {
		return &r, "external"
	}
	if r.FromEdition != current.Edition || (current.Edition != "free" && current.Edition != "pro") ||
		(pro && r.Edition != "pro") || (!pro && (r.Edition != "free" || current.Edition != "free")) ||
		!validMigrations(r.Migrations.SQLite) || !validMigrations(r.Migrations.Postgres) {
		return nil, "invalid_manifest"
	}
	swap := pro && current.Edition == "free"
	managed := c.launcher || os.Getenv("KNOWLEDGE_CORE_MANAGED") == "1"
	if swap {
		// API builds expose a short commit. The launcher must independently match the complete installed revision.
		// API 构建只暴露短提交号。启动器必须独立核对已安装版本的完整提交号。
		if current.Commit != r.Commit && (c.launcher || !shortCommitPattern.MatchString(current.Commit) || !strings.HasPrefix(r.Commit, current.Commit)) {
			return nil, "invalid_manifest"
		}
		if c.pro == nil || current.Version != r.Version || !r.RollbackCompatible || !managed {
			return &r, "external"
		}
	} else if semver.Compare(r.Version, current.Version) <= 0 {
		return &r, "current"
	} else if !r.AllowsUpgrade(current.Version) {
		return &r, "external"
	}
	if !c.status.Combined || runtime.GOOS+"/"+runtime.GOARCH != r.Platform || r.Runtime != "node24-musl" ||
		r.MinLauncher != 3 || (semver.Major(current.Version) == semver.Major(r.Version) && semver.Compare(current.Version, r.MinVersion) < 0) {
		return &r, "external"
	}
	return &r, "available"
}

// Start runs periodic checks until cancellation and returns a blocking shutdown function.
// Start 启动定时检查，返回取消并等待任务退出的函数。
func (c *Checker) Start(parent context.Context) func() {
	if c.client == nil {
		return func() {}
	}
	ctx, cancel := context.WithCancel(parent)
	done := make(chan struct{})
	go func() {
		defer close(done)
		delay := time.Duration(0)
		retry := time.Hour
		for {
			select {
			case <-ctx.Done():
				return
			case <-time.After(delay + rand.N(5*time.Minute)):
				status := c.Check(ctx)
				delay = 24 * time.Hour
				if status.State == "unavailable" {
					delay = retry
					retry = min(24*time.Hour, 2*retry)
				} else {
					retry = time.Hour
				}
			}
		}
	}()
	return func() { cancel(); <-done }
}

// DownloadFor binds a fresh check to the installed build, which may differ from the image seed.
// DownloadFor 按版本卷中的实际安装信息重新验签，不能假定其版别与镜像种子相同。
func DownloadFor(ctx context.Context, current Info, target Target, file *os.File) (*Release, error) {
	return DownloadWithProgress(ctx, current, target, file, nil)
}

// DownloadWithProgress reports bytes written against the signed size, not verification success.
// DownloadWithProgress 按签名清单中的大小报告写入量，下载完成不代表校验成功。
func DownloadWithProgress(ctx context.Context, current Info, target Target, file *os.File, progress func(int64, int64)) (*Release, error) {
	if !CanStage(current, target) {
		return nil, errors.New("upgrade target unavailable")
	}
	c := NewChecker()
	c.status.Current = current
	if current.Edition == "free" && target.Version != current.Version {
		c.pro = nil
	}
	c.status.Combined = true
	c.launcher = true
	return c.download(ctx, target, file, progress)
}

type downloadMeter struct {
	written, size int64
	report        func(int64, int64)
}

func (m *downloadMeter) Write(p []byte) (int, error) {
	m.written += int64(len(p))
	m.report(m.written, m.size)
	return len(p), nil
}

func (c *Checker) download(ctx context.Context, target Target, file *os.File, progress func(int64, int64)) (*Release, error) {
	status := c.Check(ctx)
	if !status.Matches(target) {
		return nil, errors.New("release no longer available or trusted: " + status.State)
	}
	r := status.Latest
	var body io.ReadCloser
	if r.Edition == "pro" {
		if c.pro == nil {
			return nil, ErrNoProAccess
		}
		stream, err := c.pro.Archive(ctx, status.Current, target)
		if err != nil || stream == nil {
			return nil, ErrNoProAccess
		}
		body = stream
	} else {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, releaseAssets+r.Version+"/"+r.Archive, nil)
		if err != nil {
			return nil, err
		}
		resp, err := c.client.Do(req)
		if err != nil {
			return nil, errors.New("archive download failed")
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			return nil, errors.New("archive unavailable")
		}
		body = resp.Body
	}
	defer body.Close()
	hash := sha256.New()
	dst := io.MultiWriter(file, hash)
	if progress != nil {
		progress(0, r.Size)
		dst = io.MultiWriter(dst, &downloadMeter{size: r.Size, report: progress})
	}
	n, err := io.Copy(dst, io.LimitReader(body, r.Size+1))
	if err != nil || n != r.Size || hex.EncodeToString(hash.Sum(nil)) != r.SHA256 {
		return nil, errors.New("archive integrity check failed")
	}
	return r, nil
}
