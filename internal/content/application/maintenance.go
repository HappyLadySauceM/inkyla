package application

import (
	"context"
	"log/slog"
	"time"
)

// RunRevisionCleanup expires a bounded batch at startup and each hour.
// RunRevisionCleanup 在启动时和每小时分批清理过期修订。
func (s *Service) RunRevisionCleanup(ctx context.Context, log *slog.Logger) {
	tick := time.NewTicker(time.Hour)
	defer tick.Stop()
	for {
		pass, cancel := context.WithTimeout(ctx, 10*time.Second)
		err := s.work.Within(pass, func(tx Transaction) error {
			return tx.Articles.ExpireRevisions(pass, time.Now().UTC().Add(-30*24*time.Hour))
		})
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Warn("revision cleanup failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}
