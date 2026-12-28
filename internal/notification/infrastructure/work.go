package infrastructure

import (
	"context"
	"github.com/HappyLadySauceM/inkyla/pkg/database"

	"github.com/HappyLadySauceM/inkyla/internal/notification/application"
)

// DeliveryWork binds delivery repositories explicitly to the notification transaction.
// DeliveryWork 将投递仓储显式绑定到通知事务。
type DeliveryWork struct{ db *database.DB }

func NewDeliveryWork(db *database.DB) *DeliveryWork { return &DeliveryWork{db: db} }
func (w *DeliveryWork) Within(ctx context.Context, fn func(application.Transaction) error) error {
	if w == nil || w.db == nil || ctx == nil || fn == nil {
		return application.ErrInvalidConfiguration
	}
	return storeError("notification transaction", w.db.Atomic(ctx, func(tx *database.DB) error {
		return fn(application.Transaction{Deliveries: &Store{db: tx, bound: true}})
	}))
}

// within avoids nested transactions when an explicit notification work unit supplied the connection.
// within 在显式通知工作单元已提供连接时避免嵌套事务。
func (s *Store) within(ctx context.Context, fn func(*database.DB) error) error {
	if s.bound {
		return fn(s.db)
	}
	return s.db.Atomic(ctx, fn)
}
