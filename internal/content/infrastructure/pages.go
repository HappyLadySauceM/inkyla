package infrastructure

import (
	"context"
	es "entgo.io/ent/dialect/sql"
	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"time"
)

type pageRow struct {
	ID, OrganizationID, Slug             string
	PublicSlug                           *string
	Version, Revision, PublishedRevision int64
	UpdatedAt                            time.Time
}

type pageRevisionRow struct {
	PageID   string
	Revision int64
	application.PageInput
	CreatedAt time.Time
}

func (s *Store) PageState(ctx context.Context, org, id string, lock bool) (domain.PageState, error) {
	var r pageRow
	db := s.db.From(ctx, "content_pages")
	if lock {
		db = db.Lock(es.LockUpdate)
	}
	e := db.Where("id=? AND organization_id=?", id, org).One(&r)
	v := domain.PageState{ID: r.ID, OrganizationID: r.OrganizationID, Slug: r.Slug, Revision: r.Revision, PublishedRevision: r.PublishedRevision, Version: r.Version}
	if r.PublicSlug != nil {
		v.PublicSlug = *r.PublicSlug
	}
	return v, translate(e)
}

func (s *Store) pageQuery(ctx context.Context) *database.Query {
	return s.db.From(ctx, "content_pages AS p").Join("JOIN content_page_revisions AS r ON r.page_id=p.id")
}

const pageSummary = "p.id,p.source_locale,r.revision,r.title,r.slug,r.format,r.layout,r.seo_description,r.no_index,r.created_at"

func (s *Store) PageVersion(ctx context.Context, id string, revision int64) (application.PageView, error) {
	var v application.PageView
	err := s.pageQuery(ctx).Columns("p.id,p.version,p.published_revision,r.*").Where("p.id=? AND r.revision=?", id, revision).One(&v)
	return v, translate(err)
}
func (s *Store) PageList(ctx context.Context, org, id string) ([]application.PageView, error) {
	rows := []application.PageView{}
	q := s.pageQuery(ctx).Columns(pageSummary+",p.version,p.published_revision").Where("p.organization_id=?", org)
	if id != "" {
		q = q.Where("p.id=?", id).Order("r.revision DESC")
	} else {
		q = q.Where("p.revision=r.revision").Order("p.updated_at DESC,p.id")
	}
	err := q.All(&rows)
	return rows, err
}
func (s *Store) publicPages(ctx context.Context, slug string) ([]application.PageView, error) {
	rows := []application.PageView{}
	q := s.pageQuery(ctx).Where("p.published_revision=r.revision").Columns(pageSummary).Order("r.title,p.id")
	if slug != "" {
		q = q.Where("p.public_slug=?", slug).Columns("p.id,p.source_locale,r.*")
	}
	err := q.All(&rows)
	return rows, err
}
func (s *Store) SavePage(ctx context.Context, st domain.PageState, version int64, draft *application.PageInput) error {
	r := pageRow{ID: st.ID, OrganizationID: st.OrganizationID, Version: st.Version, Revision: st.Revision, PublishedRevision: st.PublishedRevision, Slug: st.Slug, UpdatedAt: time.Now().UTC()}
	if st.PublicSlug != "" {
		r.PublicSlug = &st.PublicSlug
	}
	db := s.db
	var res database.Change
	if version == 0 {
		languages, err := s.Languages(ctx)
		if err != nil {
			return err
		}
		record := struct {
			pageRow
			SourceLocale string
		}{r, languages.Primary}
		res = db.From(ctx, "content_pages").Insert(&record)
	} else {
		res = db.From(ctx, "content_pages").Where("id=? AND organization_id=? AND version=?", st.ID, st.OrganizationID, version).SetFields(&r, "slug", "public_slug", "version", "revision", "published_revision", "updated_at")
	}
	if res.Err != nil {
		return translate(res.Err)
	}
	if res.Affected != 1 {
		return application.ErrConflict
	}
	if draft != nil {
		return translate(db.From(ctx, "content_page_revisions").Insert(&pageRevisionRow{PageID: r.ID, Revision: r.Revision, PageInput: *draft, CreatedAt: r.UpdatedAt}).Err)
	}
	if st.PublishedRevision == 0 {
		return s.stopTranslations(ctx, "page", st.ID, false)
	}
	return s.recordPublication(ctx, st.OrganizationID, "page", st.ID, st.Version)
}
func (s *Store) DeletePage(ctx context.Context, st domain.PageState) error {
	res := s.db.From(ctx, "content_pages").Where("id=? AND organization_id=? AND version=?", st.ID, st.OrganizationID, st.Version).Remove()
	if res.Err != nil {
		return translate(res.Err)
	}
	if res.Affected != 1 {
		return application.ErrConflict
	}
	return s.stopTranslations(ctx, "page", st.ID, true)
}
