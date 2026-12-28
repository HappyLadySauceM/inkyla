package infrastructure

import (
	"context"
	"strings"
	"time"

	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

type languageRow struct {
	PrimaryLocale, Enabled, Missing string
	Version                         int64
}

func (s *Store) Languages(ctx context.Context) (application.Languages, error) {
	var r languageRow
	if err := s.db.From(ctx, "content_languages").Where("id=1").One(&r); err != nil {
		return application.Languages{}, err
	}
	v := application.Languages{Primary: r.PrimaryLocale, Enabled: strings.Split(r.Enabled, ","), Missing: r.Missing, Version: r.Version}
	_, e := v.Policy()
	return v, e
}
func checked(r database.Change) error {
	if r.Err != nil {
		return translate(r.Err)
	}
	if r.Affected != 1 {
		return application.ErrConflict
	}
	return nil
}
func (s *Store) invalidate(ctx context.Context) error {
	return checked(s.db.From(ctx, "content_public_version").Where("id=1").Set(map[string]any{"version": database.Expr("version+1")}))
}
func (s *Store) SaveLanguages(ctx context.Context, l application.Languages) error {
	row := languageRow{l.Primary, strings.Join(l.Enabled, ","), l.Missing, l.Version + 1}
	if e := checked(s.db.From(ctx, "content_languages").Where("id=1 AND version=?", l.Version).SetFields(&row, "primary_locale", "enabled", "missing", "version")); e != nil {
		return e
	}
	return s.invalidate(ctx)
}
func (s *Store) SourceLocale(ctx context.Context, kind, id string) (string, error) {
	if application.IsLabel(kind) {
		var r struct{ SourceLocale string }
		e := s.db.From(ctx, "content_labels").Columns("source_locale").Where("kind=? AND resource_id=? AND active=?", kind, id, true).One(&r)
		return r.SourceLocale, translate(e)
	}
	q := s.db.From(ctx, "content_articles")
	if kind == "page" {
		q = s.db.From(ctx, "content_pages")
	}
	var r struct{ SourceLocale string }
	e := q.Columns("source_locale").Where("id=?", id).One(&r)
	return r.SourceLocale, translate(e)
}

type translationRow struct {
	Kind, ResourceID, Locale             string
	Revision, PublishedRevision, Version int64
	FirstPublishedAt                     *time.Time
}
type translationRevisionRow struct {
	Kind, ResourceID, Locale                                               string
	Revision, SourceRevision                                               int64
	SourceFormat, Title, Summary, Body, SEOTitle, SEODescription, EditorID string
	Manual                                                                 bool
	CreatedAt                                                              time.Time
}

const translationIdentity = "kind=? AND resource_id=? AND locale=?"

func (s *Store) Translation(ctx context.Context, k application.TranslationKey, revision int64) (application.TranslationView, error) {
	var state translationRow
	var v application.TranslationView
	if e := s.db.From(ctx, "content_translations").Where(translationIdentity, k.Kind, k.ID, k.Locale).One(&state); e != nil {
		return v, translate(e)
	}
	if revision == 0 {
		revision = state.Revision
	}
	var r translationRevisionRow
	if e := s.db.From(ctx, "content_translation_revisions").Where(translationIdentity+" AND revision=?", k.Kind, k.ID, k.Locale, revision).One(&r); e != nil {
		return v, translate(e)
	}
	v = application.TranslationView{TranslationKey: k, Manual: r.Manual, TranslationText: application.TranslationText{Title: r.Title, Summary: r.Summary, Body: r.Body, SEOTitle: r.SEOTitle, SEODescription: r.SEODescription}, SourceRevision: r.SourceRevision, SourceFormat: r.SourceFormat, Revision: r.Revision, PublishedRevision: state.PublishedRevision, Version: state.Version, FirstPublishedAt: state.FirstPublishedAt}
	return v, nil
}
func (s *Store) PublishedTranslations(ctx context.Context, kind, id string) ([]string, error) {
	var locales []string
	e := s.db.From(ctx, "content_translations").Columns("locale").Where("kind=? AND resource_id=? AND published_revision>0", kind, id).Order("locale").All(&locales)
	return locales, e
}
func (s *Store) SaveTranslation(ctx context.Context, v application.TranslationView, actor string, draft bool) error {
	row := translationRow{v.Kind, v.ID, v.Locale, v.Revision, v.PublishedRevision, v.Version, v.FirstPublishedAt}
	q := s.db.From(ctx, "content_translations")
	var result database.Change
	if row.Version == 1 {
		result = q.Insert(&row)
	} else {
		result = q.Where(translationIdentity+" AND version=?", v.Kind, v.ID, v.Locale, v.Version-1).SetFields(&row, "revision", "published_revision", "version", "first_published_at")
	}
	if e := checked(result); e != nil {
		return e
	}
	if !draft {
		return s.invalidate(ctx)
	}
	rev := translationRevisionRow{v.Kind, v.ID, v.Locale, v.Revision, v.SourceRevision, v.SourceFormat, v.Title, v.Summary, v.Body, v.SEOTitle, v.SEODescription, actor, v.Manual, time.Now().UTC()}
	return checked(s.db.From(ctx, "content_translation_revisions").Insert(&rev))
}

// stopTranslations also advances unpublished versions to fence pending requests across a source withdrawal.
// stopTranslations 同步推进未发布稿的版本号，防止旧发布请求跨越原文撤回生效。
func (s *Store) stopTranslations(ctx context.Context, kind, id string, remove bool) error {
	if err := s.db.From(ctx, "content_publications").Where("kind=? AND resource_id=?", kind, id).Remove().Err; err != nil {
		return err
	}
	q := s.db.From(ctx, "content_translations").Where("kind=? AND resource_id=?", kind, id)
	if remove {
		return q.Remove().Err
	}
	return q.Set(map[string]any{"published_revision": 0, "version": database.Expr("version+1")}).Err
}
