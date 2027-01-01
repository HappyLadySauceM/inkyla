package svc

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"
)

// Start launches configured notification and attachment maintenance workers.
// Start 启动已配置的通知及附件维护 worker。
func (s *ServiceContext) Start(ctx context.Context, log *slog.Logger) error {
	if s == nil || ctx == nil {
		return errors.New("service context and run context are required")
	}
	s.workerMu.Lock()
	defer s.workerMu.Unlock()
	if s.closed {
		return errors.New("service context is closed")
	}
	if s.Notification == nil && s.Media == nil && len(s.Extensions) == 0 {
		return nil
	}
	if s.workerCancel != nil {
		return errors.New("service workers already started")
	}
	if log == nil {
		log = slog.Default()
	}
	workerCtx, cancel := context.WithCancel(ctx)
	s.workerCancel = cancel

	done := make(chan struct{})
	s.workerDone = done
	go func() {
		defer close(done)

		var workers sync.WaitGroup
		for _, extension := range s.Extensions {
			if extension.Run != nil {
				workers.Go(func() { extension.Run(workerCtx) })
			}
		}
		if s.Notification != nil {
			workers.Go(func() { s.Notification.Run(workerCtx, log) })
		}
		if s.Content != nil {
			workers.Go(func() { s.Content.RunRevisionCleanup(workerCtx, log) })
		}
		if s.Media != nil {
			workers.Go(func() { s.Media.RunMaintenance(workerCtx, log) })
		}

		workers.Wait()
	}()
	return nil
}

// CheckReady verifies both dependencies concurrently under the caller's deadline.
// CheckReady 在调用者的期限内并发检查两个依赖。
//
// Parameters contain the caller's request-scoped context. The method returns a combined error if either connection fails.
// 参数为本次请求使用的 context；任一依赖连接失败时返回聚合错误。
func (s *ServiceContext) CheckReady(ctx context.Context) error {
	if s == nil || s.SQL == nil || s.Cache == nil {
		return errors.New("service dependencies are not initialized")
	}
	type probeResult struct{ err error }
	results := make(chan probeResult, 2)
	go func() { results <- probeResult{err: s.SQL.PingContext(ctx)} }()
	go func() { results <- probeResult{err: s.Cache.Ping(ctx)} }()
	var errs []error
	for range 2 {
		result := <-results
		if result.err != nil {
			errs = append(errs, result.err)
		}
	}
	return errors.Join(errs...)
}

// Close releases every initialized connection pool and preserves close failures.
// Close 释放所有已初始化的连接池并汇总关闭错误。
//
// No arguments are required. Returns nil when all pools close successfully; repeated closure is safe.
// 无需额外参数；所有连接池关闭成功时返回 nil，重复关闭亦可安全处理。
func (s *ServiceContext) Close() error {
	if s == nil {
		return nil
	}
	s.closeOnce.Do(func() {

		s.workerMu.Lock()
		s.closed = true
		cancel, done := s.workerCancel, s.workerDone
		s.workerCancel = nil
		s.workerDone = nil
		s.workerMu.Unlock()
		if cancel != nil {
			cancel()
			<-done
		}
		var errs []error
		if s.mediaBytes != nil {
			errs = append(errs, s.mediaBytes.Close())
		}
		if s.SQL != nil {
			errs = append(errs, s.SQL.Close())
		}
		if s.maintenanceLease != nil {
			errs = append(errs, s.maintenanceLease.Close())
		}
		if s.Cache != nil {
			errs = append(errs, s.Cache.Close())
		}
		if s.Observability != nil {
			flush, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			errs = append(errs, s.Observability.Shutdown(flush))
			cancel()
		}
		s.closeErr = errors.Join(errs...)
	})
	return s.closeErr
}
