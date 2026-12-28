package infrastructure

import (
	"context"
	"slices"

	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

// Only join the pointed revision. Resolve before search and pagination; never join an editor's draft.
// 只关联公开指针指向的版本。在搜索和分页前选定语言，绝不关联编辑草稿。
func (s *Store) localized(ctx context.Context, q *database.Query, kind, locale string, surface domain.ReadingSurface) (application.Languages, error) {
	l, e := s.Languages(ctx)
	if e != nil {
		return l, e
	}
	if !slices.Contains(l.Enabled, locale) {
		return l, application.ErrNotFound
	}
	policy, e := l.Policy()
	if e != nil {
		return l, e
	}
	fallback := []string{}
	for _, source := range policy.Enabled() {
		if _, err := policy.Resolve(surface, domain.Locale(locale), source, map[domain.Locale]int64{source: 1}); err == nil {
			fallback = append(fallback, string(source))
		}
	}
	const publishedJoin = "LEFT JOIN content_translation_revisions AS x ON x.kind=t.kind AND x.resource_id=t.resource_id AND x.locale=t.locale AND x.revision=t.published_revision"
	if kind == "page" {
		q.Join("LEFT JOIN content_translations AS t ON t.kind='page' AND t.resource_id=p.id AND t.locale=? AND t.published_revision>0", locale).
			Join(publishedJoin+" AND x.source_format=r.format").Where("x.locale IS NOT NULL OR p.source_locale IN ?", fallback)
	} else {
		q.Join("LEFT JOIN content_translations AS t ON t.kind='article' AND t.resource_id=CAST(a.id AS TEXT) AND t.locale=? AND t.published_revision>0", locale).
			Join(publishedJoin).Where("x.locale IS NOT NULL OR a.source_locale IN ?", fallback)
	}
	return l, nil
}
func (s *Store) available(ctx context.Context, l application.Languages, kind, id, source, format string) ([]string, error) {
	var published []string
	q := s.db.From(ctx, "content_translations AS t").Join("JOIN content_translation_revisions AS x ON x.kind=t.kind AND x.resource_id=t.resource_id AND x.locale=t.locale AND x.revision=t.published_revision").
		Where("t.kind=? AND t.resource_id=? AND x.source_format=?", kind, id, format).Columns("t.locale")
	if e := q.All(&published); e != nil {
		return nil, e
	}
	out := []string{}
	for _, code := range l.Enabled {
		if code == source || slices.Contains(published, code) {
			out = append(out, code)
		}
	}
	return out, nil
}
func (s *Store) LocalizedArticle(ctx context.Context, slug, locale string) (application.ArticleView, error) {
	if slug == "" {
		return application.ArticleView{}, application.ErrNotFound
	}
	rows, e := s.articleResults(ctx, application.ArticleQuery{Locale: locale, Limit: 1}, false, "", slug)
	if e != nil {
		return application.ArticleView{}, e
	}
	if len(rows) == 0 {
		return application.ArticleView{}, application.ErrNotFound
	}
	return rows[0], nil
}
func (s *Store) LocalizedPages(ctx context.Context, slug, locale string) ([]application.PageView, error) {
	q := s.pageQuery(ctx).Where("p.published_revision=r.revision")
	surface := domain.Listing
	if slug != "" {
		surface = domain.Detail
		q.Where("p.public_slug=?", slug)
	}
	l, e := s.localized(ctx, q, "page", locale, surface)
	if e != nil {
		return nil, e
	}
	const cols = "p.id,p.source_locale,COALESCE(x.locale,p.source_locale) AS resolved_locale,COALESCE(x.revision,r.revision) AS revision,COALESCE(x.title,r.title) AS title,r.slug,r.format,r.layout,COALESCE(x.seo_description,r.seo_description) AS seo_description,r.no_index,r.created_at"
	if slug != "" {
		q.Columns(cols + ",COALESCE(x.body,r.source) AS source,COALESCE(x.seo_title,r.seo_title) AS seo_title")
	} else {
		q.Columns(cols)
	}
	rows := []application.PageView{}
	if e = q.Order("COALESCE(x.title,r.title),p.id").All(&rows); e != nil {
		return nil, e
	}
	for i := range rows {
		v := &rows[i]
		v.RequestedLocale = locale
		if slug != "" {
			v.AvailableLocales, e = s.available(ctx, l, "page", v.ID, v.SourceLocale, v.Format)
			if e != nil {
				return nil, e
			}
		}
	}
	return rows, nil
}
func articleProjection(q *database.Query, in application.ArticleQuery) {
	const common = "r.article_id,r.slug,r.category,r.tags,r.cover,r.cover_position,r.featured,r.closed,r.no_index,a.source_locale,"
	const original = common + "r.revision,r.title,a.published_at,length(r.body) AS body_length"
	const translated = common + "COALESCE(x.revision,r.revision) AS revision,COALESCE(x.title,r.title) AS title,a.published_at,t.first_published_at,length(COALESCE(x.body,r.body)) AS body_length,COALESCE(x.locale,a.source_locale) AS resolved_locale"
	const details = translated + ",COALESCE(x.summary,r.summary) AS summary,COALESCE(x.seo_title,r.seo_title) AS seo_title,COALESCE(x.seo_description,r.seo_description) AS seo_description,"
	if in.Locale == "" {
		switch {
		case in.Directory:
			q.Columns(original)
		case in.Compact:
			q.Columns(original + ",r.summary,r.seo_title,r.seo_description,substr(r.body,1,100) AS body")
		default:
			q.Columns("r.*,a.source_locale,a.published_at")
		}
		return
	}
	switch {
	case in.Directory:
		q.Columns(translated)
	case in.Compact:
		q.Columns(details + "substr(COALESCE(x.body,r.body),1,100) AS body")
	default:
		q.Columns(details + "COALESCE(x.body,r.body) AS body,r.editor_id,r.organization_id,r.owner_id,r.visibility,r.properties,r.created_at")
	}
}
