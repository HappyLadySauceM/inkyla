package application

import (
	"context"
	media "github.com/HappyLadySauceM/inkyla/internal/media/contracts"
)

// Publish fixes the public revision to the expected saved draft.
// Publish 将公开版本固定到指定的已保存草稿。
func (s *Service) Publish(ctx context.Context, in PublishCommand) error {
	return s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "publish")
		if err != nil {
			return err
		}
		old := a.Snapshot()
		if in.ExpectedVersion != 0 && in.ExpectedVersion != old.Version {
			return ErrConflict
		}
		if err = a.Publish(in.ExpectedRevision); err != nil {
			return err
		}
		if err = articleReferences(ctx, tx, in.ActorID, a, "published", true); err != nil {
			return err
		}
		if err = tx.Articles.Save(ctx, a, old); err != nil {
			return err
		}
		return tx.Audit.Record(ctx, AuditRecord{in.OrganizationID, in.ActorID, "content.published", in.ID})
	})
}

// Unpublish removes public access while retaining drafts and history.
// Unpublish 撤回公开访问并保留草稿与历史。
func (s *Service) Unpublish(ctx context.Context, in PublishCommand) error {
	if in.ExpectedVersion < 1 {
		return ErrInvalid
	}
	return s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "publish")
		if err != nil {
			return err
		}
		old := a.Snapshot()
		if err = tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: in.OrganizationID, ActorID: in.ActorID, Kind: "article", ConsumerID: in.ID, Slot: "published:cover"}); err != nil {
			return err
		}
		if err = withdrawTranslations(ctx, tx, PageOwner{in.OrganizationID, in.ActorID}, "article", in.ID); err != nil {
			return err
		}
		if err = a.Unpublish(in.ExpectedVersion); err != nil {
			return err
		}
		if err = tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: in.OrganizationID, ActorID: in.ActorID, Kind: "article", ConsumerID: in.ID, Slot: "published"}); err != nil {
			return err
		}
		if err = tx.Articles.Save(ctx, a, old); err != nil {
			return err
		}
		return tx.Audit.Record(ctx, AuditRecord{in.OrganizationID, in.ActorID, "content.unpublished", in.ID})
	})
}

// Published searches bounded pages of public snapshots only.
// Published 只检索有界分页的公开快照。
func (s *Service) Published(ctx context.Context, search string, offset, limit int) ([]ArticleView, error) {
	if offset < 0 || limit < 1 || limit > 100 || len(search) > 200 {
		return nil, ErrInvalid
	}
	return s.public.Published(ctx, search, offset, limit)
}

// PublishedBySlug resolves the public permalink without exposing newer drafts.
// PublishedBySlug 解析公开链接，不暴露后续草稿。
func (s *Service) PublishedBySlug(ctx context.Context, slug string) (ArticleView, error) {
	return s.public.PublishedBySlug(ctx, slug)
}
