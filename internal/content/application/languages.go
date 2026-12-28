package application

import (
	"context"
	"slices"
	"strconv"
	"time"

	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	media "github.com/HappyLadySauceM/inkyla/internal/media/contracts"
)

type Languages struct {
	Primary string
	Enabled []string
	Missing string
	Version int64
}

func (l Languages) Policy() (domain.SiteLanguages, error) {
	var codes []domain.Locale
	if l.Enabled != nil {
		codes = make([]domain.Locale, len(l.Enabled))
	}
	for i, v := range l.Enabled {
		codes[i] = domain.Locale(v)
	}
	return domain.NewSiteLanguages(domain.Locale(l.Primary), codes, domain.MissingTranslation(l.Missing))
}

type LanguageInfo struct {
	SourceLocale, RequestedLocale, ResolvedLocale string
	AvailableLocales                              []string
}
type TranslationKey struct{ Kind, ID, Locale string }
type TranslationText struct{ Title, Summary, Body, SEOTitle, SEODescription string }
type TranslationChange struct {
	TranslationKey
	TranslationText
	Action                            string
	Revision, Version, SourceRevision int64
}
type TranslationView struct {
	Manual bool
	TranslationKey
	TranslationText
	Revision, PublishedRevision, Version, SourceRevision int64
	SourceLocale, SourceFormat                           string
	FirstPublishedAt                                     *time.Time
}
type LocalizedReader interface {
	PublicLabels(context.Context, string, bool) ([]PublicLabel, error)
	Languages(context.Context) (Languages, error)
	LocalizedArticle(context.Context, string, string) (ArticleView, error)
	LocalizedPages(context.Context, string, string) ([]PageView, error)
}
type TranslationRepository interface {
	Labels(context.Context, string) ([]Label, error)
	Label(context.Context, string, TranslationKey) (Label, error)
	SiteLabels(context.Context, string, Site, Site, bool) error
	Publication(context.Context, string, TranslationKey) (Publication, error)
	Pending(context.Context, string, int64) ([]Publication, error)
	Acknowledge(context.Context, Publication) error
	Languages(context.Context) (Languages, error)
	SaveLanguages(context.Context, Languages) error
	SourceLocale(context.Context, string, string) (string, error)
	Translation(context.Context, TranslationKey, int64) (TranslationView, error)
	PublishedTranslations(context.Context, string, string) ([]string, error)
	SaveTranslation(context.Context, TranslationView, string, bool) error
}

func (s *Service) Languages(ctx context.Context) (Languages, error) { return s.public.Languages(ctx) }
func (s *Service) SaveLanguages(ctx context.Context, o PageOwner, l Languages) error {
	if _, err := l.Policy(); err != nil || l.Version < 1 || len(l.Enabled) == 0 {
		return ErrInvalid
	}
	if l.Missing == "" {
		l.Missing = string(domain.PreferTranslations)
	}
	return s.withPageOwner(ctx, o, func(tx Transaction) error {
		if err := tx.Articles.SaveLanguages(ctx, l); err != nil {
			return err
		}
		site, e := tx.Articles.Site(ctx)
		if e != nil {
			return e
		}
		if e = site.IdentifyLinks(Site{}); e != nil {
			return e
		}
		if e = tx.Articles.SiteLabels(ctx, o.Org, site, site, true); e != nil {
			return e
		}
		return tx.Audit.Record(ctx, AuditRecord{o.Org, o.Actor, "content.languages.updated", o.Org})
	})
}
func (s *Service) LocalizedArticle(ctx context.Context, slug, locale string) (ArticleView, error) {
	if locale == "" {
		return s.PublishedBySlug(ctx, slug)
	}
	return s.public.LocalizedArticle(ctx, slug, locale)
}
func (s *Service) LocalizedPages(ctx context.Context, slug, locale string) ([]PageView, error) {
	if locale == "" {
		return s.PublicPages(ctx, slug)
	}
	v, err := s.public.LocalizedPages(ctx, slug, locale)
	if err == nil && slug != "" && len(v) == 0 {
		return nil, ErrNotFound
	}
	return v, err
}

// translationSource locks the resource and uses only its public revision as a source.
// translationSource 锁定原内容，只允许以公开版本作为翻译依据。
func translationSource(ctx context.Context, tx Transaction, o PageOwner, k TranslationKey) (int64, PageInput, error) {
	var page PageInput
	if IsLabel(k.Kind) {
		l, e := tx.Articles.Label(ctx, o.Org, k)
		return l.Revision, PageInput{Title: l.Title, Format: "text"}, e
	}
	if !domain.ValidArticleID(k.ID) {
		return 0, page, ErrInvalid
	}
	switch k.Kind {
	case "article":
		a, e := loadAuthorized(ctx, tx, o.Org, k.ID, o.Actor, "publish")
		if e != nil {
			return 0, page, e
		}
		rev := a.Snapshot().PublishedRevision
		if rev == 0 {
			return 0, page, ErrNotFound
		}
		for _, slot := range []string{"published", "revision:" + strconv.FormatInt(rev, 10)} {
			groups, err := tx.Articles.SourceGroups(ctx, o.Org, k.ID, slot)
			if err != nil {
				return 0, page, err
			}
			if len(groups) > 0 {
				return 0, page, ErrForbidden
			}
		}
		return rev, page, nil
	case "page":
		st, e := tx.Articles.PageState(ctx, o.Org, k.ID, true)
		if e != nil {
			return 0, page, e
		}
		if st.PublishedRevision == 0 {
			return 0, page, ErrNotFound
		}
		v, e := tx.Articles.PageVersion(ctx, k.ID, st.PublishedRevision)
		return st.PublishedRevision, v.PageInput, e
	}
	return 0, page, ErrInvalid
}

// Translation returns an owner's selected immutable revision, or an empty draft.
// Translation 返回站主选定的历史修订，首次编辑返回空稿。
func (s *Service) Translation(ctx context.Context, o PageOwner, k TranslationKey, rev int64) (v TranslationView, err error) {
	if rev < 0 {
		return v, ErrInvalid
	}
	err = s.withPageOwner(ctx, o, func(tx Transaction) error {
		current, page, e := translationSource(ctx, tx, o, k)
		if e != nil {
			return e
		}
		v, e = loadTranslation(ctx, tx, k, rev, current, page.Format)
		return e
	})
	return
}
func loadTranslation(ctx context.Context, tx Transaction, k TranslationKey, rev, current int64, format string) (TranslationView, error) {
	var v TranslationView
	l, e := tx.Articles.Languages(ctx)
	if e != nil {
		return v, e
	}
	source, e := tx.Articles.SourceLocale(ctx, k.Kind, k.ID)
	if e != nil {
		return v, e
	}
	if k.Locale == source || !slices.Contains(l.Enabled, k.Locale) {
		return v, ErrInvalid
	}
	v, e = tx.Articles.Translation(ctx, k, rev)
	if e == ErrNotFound && rev == 0 {
		v = TranslationView{TranslationKey: k, SourceRevision: current, SourceFormat: format}
		e = nil
	}
	v.SourceLocale = source
	return v, e
}
func translationMedia(ctx context.Context, tx Transaction, o PageOwner, k TranslationKey, slot, body string, public bool) error {
	if IsLabel(k.Kind) {
		return nil
	}
	return tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: o.Org, ActorID: o.Actor, Kind: k.Kind, ConsumerID: k.ID, Slot: "translation:" + k.Locale + ":" + slot, AssetIDs: pageAssets(body), Public: public})
}
func withdrawTranslations(ctx context.Context, tx Transaction, o PageOwner, kind, id string) error {
	locales, err := tx.Articles.PublishedTranslations(ctx, kind, id)
	if err != nil {
		return err
	}
	for _, locale := range locales {
		k := TranslationKey{kind, id, locale}
		if err = translationMedia(ctx, tx, o, k, "published", "", false); err != nil {
			return err
		}
	}
	return nil
}

// ChangeTranslation saves a revision or moves the public pointer in the same transaction as its media and audit.
// ChangeTranslation 在同一事务中保存修订或切换公开指针，并同步媒体引用和审计。
func (s *Service) ChangeTranslation(ctx context.Context, o PageOwner, c TranslationChange) (v TranslationView, err error) {
	return s.changeTranslation(ctx, o, c, 0)
}

// PublishTranslation commits a complete imported revision and its public pointer atomically.
// PublishTranslation 原子保存完整外部译稿并切换公开指针。
func (s *Service) PublishTranslation(ctx context.Context, o PageOwner, c TranslationChange, generation int64) (TranslationView, error) {
	if generation <= 0 {
		return TranslationView{}, ErrInvalid
	}
	c.Action = "save"
	return s.changeTranslation(ctx, o, c, generation)
}
func (s *Service) changeTranslation(ctx context.Context, o PageOwner, c TranslationChange, generation int64) (v TranslationView, err error) {
	err = s.withPageOwner(ctx, o, func(tx Transaction) error {
		var e error
		v, e = s.translationStep(ctx, tx, o, c, generation == 0)
		if e != nil {
			return e
		}
		if generation > 0 {
			p, e := tx.Articles.Publication(ctx, o.Org, c.TranslationKey)
			if e != nil {
				return e
			}
			if p.Generation != generation {
				return ErrConflict
			}
		}
		if generation == 0 {
			return e
		}
		c.Action, c.Revision, c.Version = "publish", v.Revision, v.Version
		v, e = s.translationStep(ctx, tx, o, c, false)
		return e
	})
	return
}
func (s *Service) translationStep(ctx context.Context, tx Transaction, o PageOwner, c TranslationChange, manual bool) (v TranslationView, err error) {
	err = func() error {
		k := c.TranslationKey
		current, page, e := translationSource(ctx, tx, o, k)
		if e != nil {
			return e
		}
		v, e = loadTranslation(ctx, tx, k, 0, current, page.Format)
		if e != nil {
			return e
		}
		t, e := domain.RestoreTranslation(v.Revision, v.PublishedRevision, v.Version)
		if e != nil {
			return e
		}
		if e = t.Change(c.Action, c.Revision, c.Version); e != nil {
			return e
		}
		v.Revision, v.PublishedRevision, v.Version = t.Revision(), t.Published(), t.Version()
		slot, body := "published", ""
		if c.Action != "unpublish" {
			if c.SourceRevision != current {
				return ErrConflict
			}
			if c.Action == "save" {
				v.Manual = manual
				v.TranslationText = c.TranslationText
				v.SourceRevision, v.SourceFormat = current, page.Format
				slot = "revision:" + strconv.FormatInt(v.Revision, 10)
			} else if v.SourceRevision != current || v.SourceFormat != page.Format {
				return ErrConflict
			}
			if IsLabel(k.Kind) {
				if !validLabel(k, v.TranslationText) {
					return ErrInvalid
				}
			} else if e = domain.ValidateTranslation(v.Title, v.Summary, v.Body, v.SEOTitle, v.SEODescription); e != nil {
				return e
			}
			if k.Kind == "page" {
				if page.Format != "markdown" && page.Format != "html" {
					return ErrFeature
				}
				page.Title, page.Source, page.SEOTitle, page.SEODescription = v.Title, v.Body, v.SEOTitle, v.SEODescription
				if e = domain.PageRevisionState(page).Validate(); e != nil {
					return e
				}
				if e = s.checkPage(ctx, tx, o, page, 0); e != nil {
					return e
				}
			} else if !IsLabel(k.Kind) {
				groups, e := inheritedSources(ctx, tx, o.Org, o.Actor, k.ID, v.Body, nil)
				if e != nil {
					return e
				}
				if len(groups) > 0 {
					return ErrForbidden
				}
			}
			body = v.Body
		}
		if e = translationMedia(ctx, tx, o, k, slot, body, c.Action == "publish"); e != nil {
			return e
		}
		if c.Action == "publish" && v.FirstPublishedAt == nil {
			now := time.Now().UTC().Truncate(time.Microsecond)
			v.FirstPublishedAt = &now
		}
		if e = tx.Articles.SaveTranslation(ctx, v, o.Actor, c.Action == "save"); e != nil {
			return e
		}
		return tx.Audit.Record(ctx, AuditRecord{o.Org, o.Actor, "content.translation." + c.Action + "." + k.Locale, k.ID})
	}()
	return
}
