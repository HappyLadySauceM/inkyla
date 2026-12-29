package version

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	jose "github.com/go-jose/go-jose/v4"
)

// The encrypted hand-off format is shared with the installed edition. Neither the code nor any feature decision is stored here.
// 两个版别共享加密交接格式，此处不存储激活码或本地权益判断。
type bindingState struct {
	Instance, Token, Refresh, Pending string
	Monitoring, DisablePending        bool
}

type bindingClaims struct {
	Schema     int    `json:"schema"`
	Issuer     string `json:"iss"`
	Product    string `json:"aud"`
	ID         string `json:"license_id"`
	Instance   string `json:"instance_id"`
	Generation int64  `json:"binding_generation"`
	Revision   int64  `json:"revision"`
	Issued     int64  `json:"iat"`
	Start      int64  `json:"nbf"`
	End        int64  `json:"exp"`
	Until      int64  `json:"entitlement_expires_at"`
	State      string `json:"state"`
	GraceUntil int64  `json:"grace_until"`
}

func (c bindingClaims) active() bool {
	now := time.Now().Unix()
	return c.ID != "" && now >= c.Start && now < c.End &&
		(c.State == "" || c.State == "active" || (c.State == "grace" && now < c.GraceUntil))
}

func (p *ProClient) claims(st bindingState) (bindingClaims, error) {
	var c bindingClaims
	jws, err := jose.ParseSignedCompact(st.Token, []jose.SignatureAlgorithm{jose.EdDSA})
	if err != nil || len(jws.Signatures) != 1 || jws.Signatures[0].Protected.KeyID != "kc1" || st.Refresh == "" {
		return c, ErrProBinding
	}
	raw, err := jws.Verify(p.pub)
	if err != nil || json.Unmarshal(raw, &c) != nil || c.Schema != 1 || c.Issuer != "knowledge-license" || c.Product != "knowledge-core" ||
		c.Instance != st.Instance || c.ID == "" || c.Generation < 1 || c.Revision < 1 || c.Start != c.Issued || c.Start <= 0 ||
		c.End <= c.Start || c.End > c.Until || c.End-c.Start > 7*86400 {
		return bindingClaims{}, ErrProBinding
	}
	return c, nil
}

func (p *ProClient) cipher() (cipher.AEAD, error) {
	key, err := p.key()
	if err != nil || len(key) != 32 {
		return nil, ErrProBinding
	}
	sum := sha256.Sum256(append([]byte("kc-license-state-v1:"), key...))
	block, err := aes.NewCipher(sum[:])
	if err != nil {
		return nil, ErrProBinding
	}
	return cipher.NewGCMWithRandomNonce(block)
}

const maxBindingBytes = 64 << 10

// Load is read-only in both processes. Reject symlinks, permissive files and replacement during open.
// 两个进程读取时均不创建文件，拒绝符号链接、权限过宽及打开期间被替换的文件。
func (p *ProClient) load() (bindingState, bindingClaims, error) {
	var st bindingState
	var cl bindingClaims
	info, err := os.Lstat(p.path)
	if errors.Is(err, os.ErrNotExist) {
		return st, cl, nil
	}
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0077 != 0 || info.Size() <= 0 || info.Size() > maxBindingBytes {
		return st, cl, ErrProBinding
	}
	file, err := os.Open(p.path)
	if err != nil {
		return st, cl, ErrProBinding
	}
	defer file.Close()
	actual, err := file.Stat()
	if err != nil || !os.SameFile(info, actual) || actual.Mode().Perm()&0077 != 0 || actual.Size() != info.Size() {
		return st, cl, ErrProBinding
	}
	data, err := io.ReadAll(io.LimitReader(file, maxBindingBytes+1))
	if err != nil || int64(len(data)) != info.Size() {
		return st, cl, ErrProBinding
	}
	aead, err := p.cipher()
	if err != nil {
		return st, cl, err
	}
	raw, err := aead.Open(nil, nil, data, nil)
	if err != nil || json.Unmarshal(raw, &st) != nil || len(st.Instance) != 26 || (st.Token == "") != (st.Refresh == "") {
		return bindingState{}, cl, ErrProBinding
	}
	if st.Token != "" {
		cl, err = p.claims(st)
	}
	return st, cl, err
}

func (p *ProClient) save(st bindingState) error {
	aead, err := p.cipher()
	if err != nil {
		return err
	}
	raw, err := json.Marshal(st)
	if err != nil || len(raw)+aead.Overhead() > maxBindingBytes {
		return ErrProBinding
	}
	dir := filepath.Dir(p.path)
	if err = os.MkdirAll(dir, 0700); err != nil {
		return ErrProBinding
	}
	tmp, err := os.CreateTemp(dir, ".binding-*")
	if err != nil {
		return ErrProBinding
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(aead.Seal(nil, nil, raw, nil))
	if errors.Join(err, tmp.Sync(), tmp.Close()) != nil || os.Rename(tmp.Name(), p.path) != nil {
		return ErrProBinding
	}
	parent, err := os.Open(dir)
	if err != nil {
		return ErrProBinding
	}
	if errors.Join(parent.Sync(), parent.Close()) != nil {
		return ErrProBinding
	}
	return nil
}

// Bound reports only whether a signed binding is present. The issuer independently decides access on each download.
// Bound 仅报告是否存在已签名的绑定。每次下载时仍由签发器独立决定是否允许。
func (p *ProClient) Bound() (bool, error) {
	_, cl, err := p.load()
	return err == nil && cl.ID != "", err
}

type exchangeRequest struct {
	Product    string `json:"product"`
	Version    string `json:"client_version"`
	Instance   string `json:"instance_id"`
	Code       string `json:"activation_code,omitempty"`
	ID         string `json:"license_id,omitempty"`
	Generation int64  `json:"binding_generation,omitempty"`
}
type exchangeResponse struct {
	Token   string `json:"license"`
	Refresh string `json:"refresh_token"`
}

func (p *ProClient) exchange(ctx context.Context, req exchangeRequest, secret, key string) (bindingState, bindingClaims, error) {
	var st bindingState
	var cl bindingClaims
	path := "/v2/activations"
	if secret != "" {
		path += "/refresh"
	}
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	res, err := p.post(ctx, path, req, secret, key)
	if err != nil {
		return st, cl, err
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 403:
		if secret == "" {
			return st, cl, ErrProInactive
		}
		return st, cl, ErrProCode
	case 400, 401, 410:
		return st, cl, ErrProCode
	case 409:
		return st, cl, ErrProConflict
	case 200:
	default:
		return st, cl, ErrProUnavailable
	}
	var reply exchangeResponse
	data, err := io.ReadAll(io.LimitReader(res.Body, 32769))
	if err != nil || len(data) > 32768 || json.Unmarshal(data, &reply) != nil {
		return st, cl, ErrProUnavailable
	}
	st = bindingState{Instance: req.Instance, Token: reply.Token, Refresh: reply.Refresh}
	cl, err = p.claims(st)
	if err != nil {
		return bindingState{}, bindingClaims{}, ErrProUnavailable
	}
	return st, cl, nil
}

// bind saves the idempotency key before sending the code. A failed transfer never consumes the local binding.
// bind 在发送激活码前持久化幂等键，传输失败时保留本地绑定供重试。
func (p *ProClient) bind(ctx context.Context, current Info, code string) error {
	st, cl, err := p.load()
	if err != nil {
		return err
	}
	if st.Instance == "" {
		st.Instance = rand.Text()
	}
	req := exchangeRequest{Product: "knowledge-core", Version: current.Version, Instance: st.Instance}
	if cl.ID != "" {
		if code == "" && cl.active() {
			return nil
		}
		refresh := req
		refresh.ID, refresh.Generation = cl.ID, cl.Generation
		next, verified, err := p.exchange(ctx, refresh, st.Refresh, rand.Text())
		if err == nil {
			if verified.ID != cl.ID || verified.Generation != cl.Generation || verified.Revision <= cl.Revision {
				return ErrProUnavailable
			}
			if verified.active() {
				next.Monitoring, next.DisablePending = st.Monitoring, st.DisablePending
				if err := p.save(next); err != nil {
					return err
				}
				if code != "" {
					return ErrProConflict
				}
				return nil
			}
		} else if !errors.Is(err, ErrProCode) {
			return err
		}
	}
	if len(code) != 29 || !strings.HasPrefix(code, "KC-") {
		return ErrProCode
	}
	if st.Pending == "" {
		st.Pending = rand.Text()
		if err := p.save(st); err != nil {
			return err
		}
	}
	req.Code = code
	next, verified, err := p.exchange(ctx, req, "", st.Pending)
	if err != nil {
		if errors.Is(err, ErrProCode) || errors.Is(err, ErrProInactive) || errors.Is(err, ErrProConflict) {
			st.Pending = ""
			if saveErr := p.save(st); saveErr != nil {
				return saveErr
			}
		}
		return err
	}
	if !verified.active() {
		return ErrProUnavailable
	}
	return p.save(next)
}
