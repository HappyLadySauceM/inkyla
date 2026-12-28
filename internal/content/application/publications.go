package application

import "context"

// Publication identifies one continuously public version, including republication of identical text.
// Publication 表示一次连续公开的版本，撤回后即使原稿相同也会更新代次。
type Publication struct {
	OrganizationID, Kind, ResourceID string
	Generation, Changed              int64
	Pending                          bool
}

type TranslationSource struct {
	Publication
	TranslationText
	Slug, Format string
	Revision     int64
	Target       TranslationView
}

// ReadTranslationSource returns only the exact public source, never unfinished edits.
// ReadTranslationSource 仅读取当前公开的原文修订，不读取未发布的编辑。
func (s *Service) ReadTranslationSource(ctx context.Context, o PageOwner, k TranslationKey) (v TranslationSource, err error) {
	err = s.withPageOwner(ctx, o, func(tx Transaction) error {
		rev, p, e := translationSource(ctx, tx, o, k)
		if e != nil {
			return e
		}
		v.Publication, e = tx.Articles.Publication(ctx, o.Org, k)
		if e != nil {
			return e
		}
		v.Revision = rev
		v.Target, e = loadTranslation(ctx, tx, k, 0, rev, p.Format)
		if e != nil {
			return e
		}
		if IsLabel(k.Kind) {
			v.Title, v.Format = p.Title, p.Format
		} else if k.Kind == "article" {
			rows, e := tx.Articles.Revisions(ctx, ArticleQuery{OrganizationID: o.Org, ID: k.ID, Revision: rev, Limit: 1})
			if e != nil {
				return e
			}
			if len(rows) != 1 {
				return ErrNotFound
			}
			a := rows[0]
			v.Slug, v.Format = a.Slug, "markdown"
			v.TranslationText = TranslationText{a.Title, a.Summary, a.Body, a.SEOTitle, a.SEODescription}
		} else {
			if p.Format != "markdown" && p.Format != "html" {
				return ErrFeature
			}
			v.Slug, v.Format = p.Slug, p.Format
			v.TranslationText = TranslationText{p.Title, "", p.Source, p.SEOTitle, p.SEODescription}
		}
		return nil
	})
	return
}

func (s *Service) PendingPublications(ctx context.Context, o PageOwner, since int64) (rows []Publication, err error) {
	err = s.withPageOwner(ctx, o, func(tx Transaction) error {
		var e error
		rows, e = tx.Articles.Pending(ctx, o.Org, since)
		return e
	})
	return
}
func (s *Service) AcknowledgePublication(ctx context.Context, o PageOwner, p Publication) error {
	if p.OrganizationID != o.Org {
		return ErrForbidden
	}
	return s.withPageOwner(ctx, o, func(tx Transaction) error { return tx.Articles.Acknowledge(ctx, p) })
}
