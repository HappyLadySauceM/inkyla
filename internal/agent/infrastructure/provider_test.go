package infrastructure

import (
	"context"
	"encoding/base64"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"syscall"
	"testing"

	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
)

func TestEndpointIsolation(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { requests.Add(1); http.Redirect(w, r, "/redirect", 307) }))
	defer server.Close()
	secret := base64.StdEncoding.EncodeToString(make([]byte, 32))
	p := NewProvider(secret)
	for _, endpoint := range []string{
		"https://key@example.com",
		"file:///tmp/model",
		"http://",
		"https://example.com/v1?key=x",
		"http://example.com/#fragment",
	} {
		if p.Validate(endpoint) == nil {
			t.Errorf("malformed model URL accepted: %s", endpoint)
		}
	}
	for _, endpoint := range []string{
		"http://model.local:3425/v1",
		"http://203.0.113.1/v1",
		"https://169.254.169.254",
		"https://[fd00:ec2::254]",
		"https://[fe80::1]",
		"https://100.100.100.200",
		"http://[::ffff:100.100.100.200]:3425/v1",
		"https://168.63.129.16",
		server.URL,
		"http://[::1]:8080/v1",
		"http://192.168.1.1:8080/v1",
		"https://10.0.0.2/v1",
		"http://[fd00::1]/v1",
		"https://api.openai.com/v1",
		"http://100.64.0.1:3425/v1",
		"https://100.127.255.254/v1",
	} {
		if p.Validate(endpoint) != nil {
			t.Errorf("rejected model %s", endpoint)
		}
	}
	key, _ := p.Seal(server.URL, "test")
	_, e := p.Generate(context.Background(), app.Settings{URL: server.URL}, key, "test", nil, false, nil)
	if e == nil || requests.Load() != 1 {
		t.Fatal("redirect followed")
	}
}

func TestProviderDialDiagnostics(t *testing.T) {
	for _, tc := range []struct {
		name        string
		cause, want error
	}{
		{"dns", &net.DNSError{Name: "fixture.invalid", Err: "fixture-secret", IsNotFound: true}, app.ErrProviderDNSNotFound},
		{"dns failure", &net.DNSError{Name: "fixture.invalid", Err: "fixture-secret"}, app.ErrProviderDNS},
		{"dns timeout", &net.DNSError{Name: "fixture.invalid", Err: "fixture-secret", IsTimeout: true}, app.ErrProviderDNSTimeout},
		{"tcp refused", syscall.ECONNREFUSED, app.ErrProviderTCPRefused},
		{"tcp timeout", context.DeadlineExceeded, app.ErrProviderTCPTimeout},
		{"tcp unreachable", syscall.ENETUNREACH, app.ErrProviderTCP},
	} {
		t.Run(tc.name, func(t *testing.T) {
			wrapped := &url.Error{Op: "Post", URL: "http://fixture.invalid/private", Err: &net.OpError{Op: "dial", Net: "tcp", Err: tc.cause}}
			if got := requestFailure(wrapped); got != tc.want {
				t.Errorf("unexpected diagnosis %v", got)
			}
		})
	}
}

func TestProviderResponseDiagnostics(t *testing.T) {
	for _, tc := range []struct {
		name, format, body string
		want               error
	}{
		{"json error", "application/json", `{"error":{"message":"fixture-secret"}}`, app.ErrProviderJSONError},
		{"bad json", "application/json", "fixture-secret", app.ErrProviderResponse},
		{"empty", "application/json", `{"choices":[]}`, app.ErrProviderEmpty},
		{"output limit", "application/json", `{"choices":[{"message":{"content":"` + strings.Repeat("x", 1025) + `"}}]}`, app.ErrProviderOutputLimit},
		{"truncated", "application/json", `{"choices":[{"finish_reason":"length","message":{"content":"partial"}}]}`, app.ErrProviderOutputLimit},
		{"filtered", "application/json", `{"choices":[{"finish_reason":"content_filter","message":{"content":"partial"}}]}`, app.ErrProviderResponse},
		{"write", "application/json", `{"choices":[{"message":{"content":"text"}}]}`, app.ErrAnswerWrite},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", tc.format)
				io.WriteString(w, tc.body)
			}))
			defer server.Close()
			p := NewProvider(base64.StdEncoding.EncodeToString(make([]byte, 32)))
			key, _ := p.Seal(server.URL, "fixture")
			_, err := p.Generate(t.Context(), app.Settings{URL: server.URL, Output: 64}, key, "fixture", nil, false, func(string) error { return io.ErrClosedPipe })
			if err != tc.want {
				t.Fatalf("unexpected diagnosis %v", err)
			}
		})
	}
}

func TestSummaryProfileAndSafeFailure(t *testing.T) {
	for _, effort := range []string{"", "high"} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			data, _ := io.ReadAll(r.Body)
			if r.URL.Path != "/v1/chat/completions" || !strings.Contains(string(data), `"max_tokens":2048`) || strings.Contains(string(data), "reasoning_effort") != (effort != "") || effort != "" && !strings.Contains(string(data), `"reasoning_effort":"high"`) {
				t.Error("wrong summary profile")
			}
			http.Error(w, "secret response", 401)
		}))
		p := NewProvider(base64.StdEncoding.EncodeToString(make([]byte, 32)))
		c := app.Settings{URL: server.URL + "/v1/chat/completions/", Output: 2048, SummaryEffort: effort, ChatEffort: "none"}
		key, err := p.Seal(c.URL, "fixture-key")
		if err != nil {
			t.Fatal(err)
		}
		_, err = p.Generate(t.Context(), c, key, "summary", nil, false, nil)
		server.Close()
		if app.TestDiagnostic(err) != app.ProviderHTTPError(401).Error() {
			t.Fatal(err)
		}
	}
}
