package infrastructure

import (
	"context"
	es "entgo.io/ent/dialect/sql"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

type sourceRow struct{ OrganizationID, ArticleID, Slot, GroupID string }

func (s *Store) SourceGroups(ctx context.Context, org, id, slot string) (out []string, e error) {
	e = s.db.From(ctx, "content_provenance").Where("organization_id = ? AND article_id = ? AND slot = ?", org, id, slot).Order("group_id").Limit(17).Columns("group_id").All(&out)
	if len(out) > 16 {
		return nil, domain.ErrInvalid
	}
	return
}
func (s *Store) AddSources(ctx context.Context, org, id, slot string, groups []string) error {
	for _, group := range groups {
		if e := s.db.From(ctx, "content_provenance").Insert(&sourceRow{OrganizationID: org, ArticleID: id, Slot: slot, GroupID: group}, es.DoNothing()).Err; e != nil {
			return e
		}
	}
	_, e := s.SourceGroups(ctx, org, id, slot)
	return e
}
func (s *Store) sourceFilter(ctx context.Context, q *database.Query, org string, proposal bool, groups []string) *database.Query {
	blocked := s.db.From(ctx, "content_provenance").Columns("1").Where("content_provenance.organization_id = ?", org)
	if proposal {
		blocked = blocked.Where("content_provenance.article_id = content_proposals.article_id AND content_provenance.slot = ('proposal:' || content_proposals.id)")
	} else {
		blocked = blocked.Where("content_provenance.article_id = content_articles.id AND content_provenance.slot = 'draft'")
	}
	if len(groups) > 0 {
		blocked = blocked.Where("group_id NOT IN ?", groups)
	}
	return q.Where("NOT EXISTS (?)", blocked)
}
