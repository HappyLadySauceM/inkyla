package infrastructure

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"syscall"
	"time"

	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
)

type Provider struct {
	box cipher.AEAD
}

func NewProvider(secret string) *Provider {
	p := &Provider{}
	key, e := base64.StdEncoding.DecodeString(secret)
	if e == nil && len(key) == 32 {
		b, _ := aes.NewCipher(key)
		p.box, _ = cipher.NewGCMWithRandomNonce(b)
	}
	return p
}

func (p *Provider) Ready() bool { return p.box != nil }

func (p *Provider) Seal(endpoint, key string) (string, error) {
	if !p.Ready() {
		return "", app.Unavailable
	}
	return base64.StdEncoding.EncodeToString(p.box.Seal(nil, nil, []byte(key), []byte(endpoint))), nil
}

func (p *Provider) Validate(endpoint string) error {
	u, e := url.Parse(endpoint)
	if e != nil || len(endpoint) > 1024 || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || strings.Contains(endpoint, "#") || (u.Scheme != "https" && u.Scheme != "http") {
		return app.Invalid
	}
	return nil
}

type completion struct {
	Choices []struct {
		Message, Delta struct {
			Content   string          `json:"content"`
			Calls     json.RawMessage `json:"tool_calls"`
			Reasoning string          `json:"reasoning_content"`
		}
		FinishReason string `json:"finish_reason"`
	}
	Usage app.TokenUsage
	Error json.RawMessage
}

// Optional streaming transport is linked with the visitor answer module.
// 流式传输适配器由访客问答模块静态装配。
var streaming struct {
	prepare  func(context.Context, map[string]any)
	consume  func(context.Context, completion) (bool, error)
	rejected func(context.Context, *http.Response)
	request  func(map[string]any, func() (*http.Response, error)) (*http.Response, error)
	decode   func(*io.LimitedReader, func(completion) error) error
}

func requestFailure(err error) error {
	// A DNS failure can itself be wrapped in a TCP dial error.
	// TCP 拨号错误内部可能包含 DNS 解析错误。
	var dns *net.DNSError
	var op *net.OpError
	var cert *tls.CertificateVerificationError
	switch {
	case errors.As(err, &dns):
		if dns.Timeout() {
			return app.ErrProviderDNSTimeout
		}
		if dns.IsNotFound {
			return app.ErrProviderDNSNotFound
		}
		return app.ErrProviderDNS
	case errors.As(err, &op) && op.Op == "dial" && strings.HasPrefix(op.Net, "tcp"):
		if op.Timeout() {
			return app.ErrProviderTCPTimeout
		}
		if errors.Is(err, syscall.ECONNREFUSED) {
			return app.ErrProviderTCPRefused
		}
		return app.ErrProviderTCP
	case errors.As(err, &cert):
		return app.ErrProviderTLS
	case errors.Is(err, context.DeadlineExceeded):
		return context.DeadlineExceeded
	case errors.Is(err, app.Invalid):
		return app.Invalid
	default:
		return app.ErrProviderNetwork
	}
}

func (p *Provider) Generate(ctx context.Context, c app.Settings, secret, model string, msg []app.Message, stream bool, emit func(string) error) (app.TokenUsage, error) {
	return p.GenerateWithAdmission(ctx, c, secret, model, msg, stream, emit, nil)
}

// GenerateWithAdmission reserves usage after local validation, once for a logical generation.
// GenerateWithAdmission 在本地校验通过后预留用量，兼容参数协商不重复扣减。
func (p *Provider) GenerateWithAdmission(ctx context.Context, c app.Settings, secret, model string, msg []app.Message, stream bool, emit func(string) error, admit func() error) (app.TokenUsage, error) {
	var usage app.TokenUsage
	if !p.Ready() || p.Validate(c.URL) != nil {
		return usage, app.Unavailable
	}
	b, e := base64.StdEncoding.DecodeString(secret)
	if e != nil {
		return usage, app.ErrProviderKey
	}
	key, e := p.box.Open(nil, nil, b, []byte(c.URL))
	if e != nil {
		return usage, app.ErrProviderKey
	}
	payload := map[string]any{"messages": msg, "model": model, "max_tokens": c.Output, "stream": stream}
	effort := c.SummaryEffort
	if stream {
		effort = c.ChatEffort
	}
	if effort != "" {
		payload["reasoning_effort"] = effort
	}
	if stream && streaming.prepare != nil {
		streaming.prepare(ctx, payload)
	}
	endpoint := strings.TrimRight(c.URL, "/")
	if !strings.HasSuffix(endpoint, "/chat/completions") {
		endpoint += "/chat/completions"
	}
	t := &http.Transport{DisableKeepAlives: true, ResponseHeaderTimeout: 40 * time.Second, TLSHandshakeTimeout: 10 * time.Second}
	client := http.Client{Transport: t, Timeout: 85 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	request := func() (*http.Response, error) {
		data, err := json.Marshal(payload)
		if err != nil {
			return nil, app.Invalid
		}
		req, e := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(data))
		if e != nil {
			return nil, app.Invalid
		}
		req.Header.Set("Authorization", "Bearer "+string(key))
		req.Header.Set("Content-Type", "application/json")
		if stream {
			req.Header.Set("Accept", "text/event-stream, application/json")
		}
		if admit != nil {
			if err := admit(); err != nil {
				return nil, err
			}
			admit = nil
		}
		return client.Do(req)
	}
	var resp *http.Response
	if stream {
		if streaming.request == nil || streaming.decode == nil {
			return usage, app.Unavailable
		}
		resp, e = streaming.request(payload, request)
	} else {
		resp, e = request()
	}
	if e != nil {
		return usage, requestFailure(e)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		if stream && streaming.rejected != nil {
			streaming.rejected(ctx, resp)
		}
		return usage, app.ProviderHTTPError(resp.StatusCode)
	}
	body := &io.LimitedReader{R: resp.Body, N: 4 << 20}
	isStream := stream && !strings.Contains(resp.Header.Get("Content-Type"), "application/json")
	var size int
	var hasCalls bool
	read := func(v completion) error {
		if len(v.Error) > 0 && string(v.Error) != "null" {
			return app.ErrProviderJSONError
		}
		if v.Usage.Input != nil {
			usage.Input = v.Usage.Input
		}
		if v.Usage.Output != nil {
			usage.Output = v.Usage.Output
		}
		usage.Total = max(usage.Total, v.Usage.Total)
		if usage.Input != nil && usage.Output != nil && usage.Total == 0 {
			usage.Total = *usage.Input + *usage.Output
		}
		if len(v.Choices) == 0 {
			return nil
		}
		// Truncated non-streaming output must never become a complete saved result.
		// 非流式输出被截断时，不能把残缺的内容当作完整结果保存。
		if !stream {
			switch v.Choices[0].FinishReason {
			case "length":
				return app.ErrProviderOutputLimit
			case "content_filter":
				return app.ErrProviderResponse
			}
		}
		if stream && streaming.consume != nil {
			found, err := streaming.consume(ctx, v)
			if err != nil {
				return err
			}
			hasCalls = hasCalls || found
		}
		text := v.Choices[0].Delta.Content
		if text == "" {
			text = v.Choices[0].Message.Content
		}
		size += len(text)
		if size == 0 && v.Choices[0].FinishReason == "length" {
			return app.ErrProviderOutputLimit
		}
		if size > min(131072, c.Output*16) {
			return app.ErrProviderOutputLimit
		}
		if emit != nil && text != "" {
			if err := emit(text); err != nil {
				return app.ErrAnswerWrite
			}
		}
		return nil
	}
	if isStream {
		if err := streaming.decode(body, read); err != nil {
			return usage, err
		}
	} else {
		var v completion
		if err := json.NewDecoder(body).Decode(&v); err != nil {
			if errors.Is(err, context.DeadlineExceeded) {
				return usage, context.DeadlineExceeded
			}
			if body.N == 0 {
				return usage, app.ErrProviderBodyLimit
			}
			return usage, app.ErrProviderResponse
		}
		if err := read(v); err != nil {
			return usage, err
		}
	}
	if size == 0 && !hasCalls {
		return usage, app.ErrProviderEmpty
	}
	return usage, nil
}
