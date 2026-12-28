package infrastructure

import (
	"context"
	es "entgo.io/ent/dialect/sql"
	app "github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"time"
)

// Coalesce pending changes inside the publisher transaction. A stale receipt cannot clear a newer event.
// 在发布事务内合并尚未消费的变更，旧回执不能清除新事件。
func (s *Store) recordPublication(ctx context.Context, org, kind, id string, generation int64) error {
	p := app.Publication{OrganizationID: org, Kind: kind, ResourceID: id, Generation: generation, Changed: time.Now().UnixNano(), Pending: true}
	return checked(s.db.From(ctx, "content_publications").Insert(&p, es.ConflictColumns("kind", "resource_id"), database.ReplaceColumns("generation", "changed", "pending")))
}
func (s *Store) Publication(ctx context.Context, org string, k app.TranslationKey) (p app.Publication, err error) {
	err = s.db.From(ctx, "content_publications").Where("organization_id=? AND kind=? AND resource_id=?", org, k.Kind, k.ID).One(&p)
	return p, translate(err)
}
func (s *Store) Pending(ctx context.Context, org string, since int64) (rows []app.Publication, err error) {
	err = s.db.From(ctx, "content_publications").Where("organization_id=? AND pending=? AND changed>?", org, true, since).Order("changed,kind,resource_id").Limit(32).All(&rows)
	return
}
func (s *Store) Acknowledge(ctx context.Context, p app.Publication) error {
	return s.db.From(ctx, "content_publications").Where("organization_id=? AND kind=? AND resource_id=? AND generation=?", p.OrganizationID, p.Kind, p.ResourceID, p.Generation).Set(map[string]any{"pending": false}).Err
}
