package application

import (
	"context"
	media "github.com/HappyLadySauceM/inkyla/internal/media/contracts"
	"strconv"
)

// Revisions returns one bounded page of authorized snapshots.
// Revisions 返回一页有界的已授权快照。
func (s *Service) Revisions(ctx context.Context, in ArticleQuery) ([]ArticleView, error) {
	var validationErr error
	in, validationErr = pageQuery(in)
	if validationErr != nil {
		return nil, validationErr
	}
	var out []ArticleView
	err := s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "read")
		if err != nil {
			return err
		}
		out, err = tx.Articles.Revisions(ctx, in)
		state := a.Snapshot()
		for i := range out {
			out[i].Autosave = state.Autosave && state.Revision == out[i].Revision
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func clearRevisionMedia(ctx context.Context, tx Transaction, org, actor, id string, revision int64) error {
	slot := "revision:" + strconv.FormatInt(revision, 10)
	for _, key := range []string{slot, slot + ":cover"} {
		if err := tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: org, ActorID: actor, Kind: "article", ConsumerID: id, Slot: key}); err != nil {
			return err
		}
	}
	return nil
}

// DeleteRevisions checks every requested snapshot under the article lock before deleting any.
// DeleteRevisions 在文章锁内校验所有选中版本，再统一删除。
func (s *Service) DeleteRevisions(ctx context.Context, in ArticleQuery, revisions []int64) error {
	if len(revisions) == 0 || len(revisions) > 500 {
		return ErrInvalid
	}
	return s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "delete")
		if err != nil {
			return err
		}
		seen := make(map[int64]bool, len(revisions))
		for _, revision := range revisions {
			if seen[revision] {
				return ErrInvalid
			}
			seen[revision] = true
			if err = a.CheckRevisionDeletion(revision); err != nil {
				return err
			}
		}
		if err = tx.Articles.DeleteRevisions(ctx, in.OrganizationID, in.ID, revisions); err != nil {
			return err
		}
		for _, revision := range revisions {
			if err = clearRevisionMedia(ctx, tx, in.OrganizationID, in.ActorID, in.ID, revision); err != nil {
				return err
			}
		}
		return tx.Audit.Record(ctx, AuditRecord{in.OrganizationID, in.ActorID, "content.revision_deleted", in.ID})
	})
}
