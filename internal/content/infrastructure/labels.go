package infrastructure

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	es "entgo.io/ent/dialect/sql"
	app "github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

func (s *Store) Labels(ctx context.Context, org string) (rows []app.Label, e error) {
	e = s.db.From(ctx, "content_labels").Where("organization_id=? AND active=?", org, true).Order("kind,resource_id").All(&rows)
	return
}
func (s *Store) Label(ctx context.Context, org string, k app.TranslationKey) (l app.Label, e error) {
	e = s.db.From(ctx, "content_labels").Where("organization_id=? AND kind=? AND resource_id=? AND active=?", org, k.Kind, k.ID, true).Lock(es.LockUpdate).One(&l)
	return l, translate(e)
}
func (s *Store) PublicLabels(ctx context.Context, locale string, site bool) (rows []app.PublicLabel, err error) {
	languages, err := s.Languages(ctx)
	if err != nil {
		return nil, err
	}
	if !slices.Contains(languages.Enabled, locale) {
		return nil, app.ErrInvalid
	}
	kinds := []string{"categories", "tags"}
	if site {
		kinds = []string{"site", "navigation"}
	}
	err = s.db.From(ctx, "content_labels l").
		Join("JOIN content_translations t ON t.kind=l.kind AND t.resource_id=l.resource_id").
		Join("JOIN content_translation_revisions r ON r.kind=t.kind AND r.resource_id=t.resource_id AND r.locale=t.locale AND r.revision=t.published_revision").
		Where("l.active=? AND l.kind IN ? AND t.locale=? AND l.source_locale<>?", true, kinds, locale, locale).
		Columns("l.kind,l.resource_id,l.title AS source,r.title").All(&rows)
	return
}

// Serialize reference transitions so concurrent withdrawals cannot leave a phantom public term.
// 串行更新公开引用，防止并发撤回后仍保留可翻译的分类或标签。
func (s *Store) lockLanguage(ctx context.Context) (string, error) {
	var row languageRow
	e := s.db.From(ctx, "content_languages").Where("id=1").Lock(es.LockUpdate).One(&row)
	return row.PrimaryLocale, e
}
func (s *Store) setLabel(ctx context.Context, org, kind, id, text, locale string, seed bool) error {
	active := strings.TrimSpace(text) != ""
	var v app.Label
	e := s.db.From(ctx, "content_labels").Where("kind=? AND resource_id=?", kind, id).Lock(es.LockUpdate).One(&v)
	if errors.Is(e, database.ErrMissing) {
		if !active {
			return nil
		}
		v = app.Label{OrganizationID: org, Kind: kind, ResourceID: id, SourceLocale: locale}
	} else if e != nil {
		return e
	} else if v.OrganizationID != org {
		return app.ErrForbidden
	} else if v.Active == active && (!active || v.Title == text) {
		return nil
	}
	v.Active, v.Title = active, text
	v.Revision++
	if v.Revision == 1 {
		if e := checked(s.db.From(ctx, "content_labels").Insert(&v)); e != nil {
			return e
		}
	} else {
		if e := checked(s.db.From(ctx, "content_labels").Where("kind=? AND resource_id=? AND revision=?", kind, id, v.Revision-1).SetFields(&v, "revision", "title", "active")); e != nil {
			return e
		}
	}
	if !active {
		return s.db.From(ctx, "content_publications").Where("kind=? AND resource_id=?", kind, id).Remove().Err
	}
	if seed {
		return checked(s.db.From(ctx, "content_publications").Insert(&app.Publication{OrganizationID: org, Kind: kind, ResourceID: id, Generation: v.Revision}))
	}
	return s.recordPublication(ctx, org, kind, id, v.Revision)
}

func (s *Store) SiteLabels(ctx context.Context, org string, old, next app.Site, seed bool) error {
	locale, e := s.lockLanguage(ctx)
	if e != nil {
		return e
	}
	before := old.PublicText()
	// Links to withdrawn pages are absent from the public navigation.
	// 已撤回页面在公开导航中不可见，不向翻译任务提供其文案。
	visible := func(links []app.FooterLink) ([]app.FooterLink, error) {
		links = slices.Clone(links)
		for i, x := range links {
			if x.PageID == "" || x.Hidden {
				continue
			}
			st, err := s.PageState(ctx, org, x.PageID, false)
			if err != nil && !errors.Is(err, app.ErrNotFound) {
				return nil, err
			}
			links[i].Hidden = st.PublishedRevision == 0
		}
		return links, nil
	}
	for _, links := range []*[]app.FooterLink{&next.Navigation, &next.BottomLinks, &next.FooterLinks} {
		*links, e = visible(*links)
		if e != nil {
			return e
		}
	}
	after := next.PublicText()
	for kind, fields := range after {
		for id, p := range fields {
			prev := before[kind][id]
			if e := s.setLabel(ctx, org, kind, id, *p, locale, seed || prev != nil && *prev == *p && kind == "site"); e != nil {
				return e
			}
		}
		for id := range before[kind] {
			if fields[id] == nil {
				if e := s.setLabel(ctx, org, kind, id, "", locale, false); e != nil {
					return e
				}
			}
		}
	}
	return nil
}

type termUse struct{ OrganizationID, ArticleID, Kind, Slug string }

func (s *Store) refreshTerm(ctx context.Context, org, kind, slug, locale string) error {
	var use termUse
	e := s.db.From(ctx, "content_term_uses").Where("kind=? AND slug=?", kind, slug).Limit(1).One(&use)
	if e != nil && !errors.Is(e, database.ErrMissing) {
		return e
	}
	var term app.Term
	if e == nil {
		org = use.OrganizationID
		e = s.db.From(ctx, "content_terms").Where("kind=? AND slug=?", kind, slug).One(&term)
		if e != nil && !errors.Is(e, database.ErrMissing) {
			return e
		}
	}
	if org == "" {
		return nil
	}
	return s.setLabel(ctx, org, kind, slug, term.Name, locale, false)
}

// Track only the published snapshot. A private draft may already have different slugs.
// 仅更新公开快照的引用。此时私有草稿可能已换用其他分类标签。
func (s *Store) syncUses(ctx context.Context, org, id, category, raw string) error {
	locale, e := s.lockLanguage(ctx)
	if e != nil {
		return e
	}
	var previous []termUse
	if e = s.db.From(ctx, "content_term_uses").Where("article_id=?", id).All(&previous); e != nil {
		return e
	}
	var tags []string
	if raw != "" {
		if e = json.Unmarshal([]byte(raw), &tags); e != nil {
			return e
		}
	}
	next := map[termUse]bool{}
	if category != "" {
		next[termUse{org, id, "categories", category}] = true
	}
	for _, tag := range tags {
		if tag != "" {
			next[termUse{org, id, "tags", tag}] = true
		}
	}
	for _, u := range previous {
		if next[u] {
			delete(next, u)
			continue
		}
		if e = s.db.From(ctx, "content_term_uses").Where("article_id=? AND kind=? AND slug=?", id, u.Kind, u.Slug).Remove().Err; e != nil {
			return e
		}
		if e = s.refreshTerm(ctx, org, u.Kind, u.Slug, locale); e != nil {
			return e
		}
	}
	for u := range next {
		if e = checked(s.db.From(ctx, "content_term_uses").Insert(&u)); e != nil {
			return e
		}
		if e = s.refreshTerm(ctx, org, u.Kind, u.Slug, locale); e != nil {
			return e
		}
	}
	return nil
}
