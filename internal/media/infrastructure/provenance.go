package infrastructure

import (
	"context"
	es "entgo.io/ent/dialect/sql"
	"github.com/HappyLadySauceM/inkyla/internal/media/domain"
)

type sourceRow struct{ OrganizationID, AssetID, GroupID string }

func (s *Store) SourceGroups(ctx context.Context, org, id string) (out []string, e error) {
	e = s.db.From(ctx, "media_provenance").Where("organization_id = ? AND asset_id = ?", org, id).Order("group_id").Limit(17).Columns("group_id").All(&out)
	if len(out) > 16 {
		return nil, domain.ErrInvalid
	}
	return
}

// AddSources only appends restrictions; replacing bytes cannot erase prior provenance.
// AddSources 仅追加限制；覆盖字节不能抹掉既有来源。
func (s *Store) AddSources(ctx context.Context, org, id string, groups []string) error {
	for _, group := range groups {
		if e := s.db.From(ctx, "media_provenance").Insert(&sourceRow{OrganizationID: org, AssetID: id, GroupID: group}, es.DoNothing()).Err; e != nil {
			return e
		}
	}
	_, e := s.SourceGroups(ctx, org, id)
	return e
}
