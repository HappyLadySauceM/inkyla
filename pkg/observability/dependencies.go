package observability

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"sync"

	"github.com/redis/go-redis/v9"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/trace"
)

// InstrumentDatabase records operation names without SQL parameters or payloads.
// InstrumentDatabase 仅记录操作类型，不记录 SQL 参数和内容。
func (r *Runtime) InstrumentDatabase(db interface {
	Name() string
	SetObserver(func(context.Context, string) (context.Context, func(error)))
}) error {
	system := db.Name()
	if system == "postgres" {
		system = "postgresql"
	}
	db.SetObserver(func(ctx context.Context, operation string) (context.Context, func(error)) {
		return r.Start(ctx, db.Name()+"."+operation, trace.SpanKindClient, trace.WithAttributes(attribute.String("db.system.name", system), attribute.String("db.operation.name", operation)))
	})
	return nil
}

type cacheHook struct{ runtime *Runtime }

func (h cacheHook) DialHook(next redis.DialHook) redis.DialHook {
	return func(ctx context.Context, network, addr string) (conn net.Conn, err error) {
		ctx, end := h.runtime.Start(ctx, "redis.connect", trace.SpanKindClient)
		defer func() { end(err) }()
		return next(ctx, network, addr)
	}
}
func (h cacheHook) ProcessHook(next redis.ProcessHook) redis.ProcessHook {
	return func(ctx context.Context, cmd redis.Cmder) (err error) {
		ctx, end := h.runtime.Start(ctx, "redis."+cmd.Name(), trace.SpanKindClient)
		defer func() { end(err) }()
		return next(ctx, cmd)
	}
}
func (h cacheHook) ProcessPipelineHook(next redis.ProcessPipelineHook) redis.ProcessPipelineHook {
	return func(ctx context.Context, cmds []redis.Cmder) (err error) {
		ctx, end := h.runtime.Start(ctx, "redis.pipeline", trace.SpanKindClient, trace.WithAttributes(attribute.Int("command_count", len(cmds))))
		defer func() { end(err) }()
		return next(ctx, cmds)
	}
}

// InstrumentRedis adds client hooks that record command names without keys or arguments.
// InstrumentRedis 添加客户端 hook，只记录命令名称，不记录键或参数。
func (r *Runtime) InstrumentRedis(client *redis.Client) { client.AddHook(cacheHook{r}) }

type httpTransport struct {
	runtime *Runtime
	base    http.RoundTripper
}

// RoundTrip propagates W3C context without recording headers, query values or bodies.
// RoundTrip 传播 W3C 上下文，不记录请求头、查询值或正文。
func (t httpTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	ctx, end := t.runtime.Start(req.Context(), "HTTP "+req.Method, trace.SpanKindClient, trace.WithAttributes(attribute.String("server.address", req.URL.Hostname()), attribute.String("http.request.method", req.Method)))
	copy := req.Clone(ctx)
	Propagator.Inject(ctx, propagation.HeaderCarrier(copy.Header))
	response, err := t.base.RoundTrip(copy)
	if err != nil {
		end(err)
		return response, err
	}
	trace.SpanFromContext(ctx).SetAttributes(attribute.Int("http.response.status_code", response.StatusCode))
	var statusErr error
	if response.StatusCode >= 400 {
		statusErr = errors.New("HTTP dependency rejected request")
	}
	if response.Body == nil {
		end(statusErr)
	} else {
		response.Body = &observedBody{ReadCloser: response.Body, end: end, statusErr: statusErr}
	}
	return response, nil
}

// observedBody includes bounded response consumption in client duration without recording its content.
// observedBody 将受限响应读取计入客户端耗时，不记录内容。
type observedBody struct {
	io.ReadCloser
	once      sync.Once
	end       func(error)
	statusErr error
}

func (b *observedBody) finish(err error) { b.once.Do(func() { b.end(errors.Join(b.statusErr, err)) }) }
func (b *observedBody) Read(value []byte) (int, error) {
	n, err := b.ReadCloser.Read(value)
	if errors.Is(err, io.EOF) {
		b.finish(nil)
	} else if err != nil {
		b.finish(err)
	}
	return n, err
}
func (b *observedBody) Close() error { err := b.ReadCloser.Close(); b.finish(err); return err }

// HTTPTransport wraps base (the default transport if nil), propagating W3C context through response consumption.
// HTTPTransport 包装 base（nil 时使用默认传输），传播 W3C 并观测至响应读取结束。
func (r *Runtime) HTTPTransport(base http.RoundTripper) http.RoundTripper {
	if base == nil {
		base = http.DefaultTransport
	}
	return httpTransport{r, base}
}
