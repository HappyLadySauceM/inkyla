package application

import (
	"context"
	"errors"
	content "github.com/HappyLadySauceM/inkyla/internal/content/contracts"
)

// References omits unreadable consumers rather than exposing private IDs or titles.
// References 省略不可读的消费方，不泄露私有 ID 或标题。
func (s *Service) References(ctx context.Context, actor, org, id string) (rows []ReferenceView, err error) {
	rows = []ReferenceView{}
	err = s.work.Within(ctx, func(tx Transaction) error {
		if _, e := authorize(ctx, tx, actor, org, id, false); e != nil {
			return e
		}
		refs, e := tx.Store.References(ctx, id)
		if e != nil {
			return e
		}
		articles := make(map[string]int)
		for _, r := range refs {
			if tx.Content == nil {
				return errors.New("content reference reader unavailable")
			}
			info, e := tx.Content.ReadReference(ctx, content.ReferenceRequest{OrganizationID: org, ActorID: actor, Kind: r.Kind, ID: r.ConsumerID, Slot: r.Slot})
			if e != nil {
				return e
			}
			if info.Readable {
				if r.Kind == "article" {
					if i, ok := articles[r.ConsumerID]; ok {
						rows[i].Public = rows[i].Public || r.Public
						continue
					}
					articles[r.ConsumerID] = len(rows)
				}
				r.Title = info.Title
				rows = append(rows, r)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return
}

// ArticleCounts counts visible assets once per article on the owner's article page.
// ArticleCounts 为站主的文章分页批量统计去重后的可见附件数。
func (s *Service) ArticleCounts(ctx context.Context, actor, org string, ids []string) (counts map[string]int64, err error) {
	if len(ids) > 100 {
		return nil, ErrInvalid
	}
	err = s.readable(ctx, Query{ActorID: actor, OrganizationID: org}, func(tx Transaction, q Query, role string) error {
		if role != "owner" {
			return ErrForbidden
		}
		var e error
		counts, e = tx.Store.ArticleCounts(ctx, q, ids)
		return e
	})
	return
}
