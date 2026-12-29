// Package infrastructure persists blog articles and immutable revisions.
// Package infrastructure 持久化博客文章与不可变版本。
package infrastructure

import (
	"context"
	"encoding/json"
	es "entgo.io/ent/dialect/sql"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"strings"
	"time"
)

type Store struct {
	db     *database.DB
	public publicCache
}

func NewStore(db *database.DB) *Store { return &Store{db: db} }

type articleRow struct {
	SourceLocale   string
	BodyLength     int `db:",read"`
	SEOTitle       string
	SEODescription string
	NoIndex        bool

	Autosave       bool
	Cover, Summary string
	Properties     string
	CoverPosition  string
	Featured       int
	Closed         bool
	PublishedAt    *time.Time

	ID                                                                               string
	OrganizationID, OwnerID, EditorID, Title, Slug, Body, Category, Tags, Visibility string
	Revision, PublishedRevision, Version                                             int64
	PublicSlug                                                                       *string
	CreatedAt, UpdatedAt                                                             time.Time
}

type revisionRow struct {
	FirstPublishedAt *time.Time `db:",read"`
	SourceLocale     string     `db:",read"`
	ResolvedLocale   string     `db:",read"`
	BodyLength       int        `db:",read"`
	SEOTitle         string
	SEODescription   string
	NoIndex          bool

	Cover, Summary string
	Properties     string
	CoverPosition  string
	Featured       int
	Closed         bool
	PublishedAt    *time.Time `db:",read"`

	ArticleID                                                                        string
	Revision                                                                         int64
	OrganizationID, OwnerID, EditorID, Title, Slug, Body, Category, Tags, Visibility string
	CreatedAt                                                                        time.Time
}

type siteRow struct {
	HomeBackgroundAssetID string

	Discovery          *application.Discovery    `db:",json"`
	FoundedOn          string                    `json:"founded_on"`
	HomeMotion         *application.HomeMotion   `db:",json"`
	HomeAnimations     *bool                     `json:"home_animations"`
	RegistrationClosed bool                      `json:"registration_closed"`
	IcpNumber          string                    `json:"icp_number"`
	PoliceNumber       string                    `json:"police_number"`
	Copyright          string                    `json:"copyright"`
	Sidebar            []application.SidebarItem `db:",json"`
	Navigation         []application.FooterLink  `db:",json"`
	BottomLinks        []application.FooterLink  `db:",json"`
	SocialLinks        []application.SocialLink  `db:",json"`
	FooterLinks        []application.FooterLink  `db:",json"`
	Avatar             string                    `json:"avatar"`
	Nickname           string                    `json:"nickname"`
	Bio                string                    `json:"bio"`
	Slogan             string                    `json:"slogan"`
	Subtitle           string                    `json:"subtitle"`
	Announcement       string                    `json:"announcement"`
	Github             string                    `json:"github"`
	Website            string                    `json:"website"`

	Closed bool
	Icon   string

	ID                                                                                              int
	Title, Description, LogoAssetID, BrandColor, Theme, SEOTitle, SEODescription, ShareImageAssetID string
	Version                                                                                         int64
}

func translate(err error) error {
	if errors.Is(err, database.ErrMissing) {
		return application.ErrNotFound
	}
	if errors.Is(err, database.ErrDuplicate) {
		return application.ErrConflict
	}
	return err
}
func restore(r articleRow) (domain.Article, error) {
	var tags []string
	if err := json.Unmarshal([]byte(r.Tags), &tags); err != nil {
		return domain.Article{}, err
	}
	return domain.RestoreArticle(domain.ArticleState{Autosave: r.Autosave, Cover: r.Cover, Summary: r.Summary, Properties: r.Properties, SEOTitle: r.SEOTitle, SEODescription: r.SEODescription, NoIndex: r.NoIndex, CoverPosition: r.CoverPosition, Featured: r.Featured, Closed: r.Closed, PublishedAt: r.PublishedAt, ID: domain.ArticleID(r.ID), OrganizationID: domain.OrganizationID(r.OrganizationID), OwnerID: domain.PrincipalID(r.OwnerID), EditorID: domain.PrincipalID(r.EditorID), Title: r.Title, Slug: r.Slug, Body: r.Body, Category: r.Category, Tags: tags, Visibility: r.Visibility, Revision: r.Revision, PublishedRevision: r.PublishedRevision, Version: r.Version})
}
func (s *Store) Load(ctx context.Context, org, id string) (domain.Article, error) {
	var r articleRow
	err := s.db.From(ctx, "content_articles").Lock(es.LockUpdate).Where("organization_id=? AND id=?", org, id).One(&r)
	if err != nil {
		return domain.Article{}, translate(err)
	}
	return restore(r)
}

// Inspect reads descriptions without acquiring mutation locks across consumer references.
// Inspect 读取说明时不跨消费方获取变更锁。
func (s *Store) Inspect(ctx context.Context, org, id string) (domain.Article, error) {
	var r articleRow
	if e := s.db.From(ctx, "content_articles").Where("organization_id=? AND id=?", org, id).One(&r); e != nil {
		return domain.Article{}, translate(e)
	}
	return restore(r)
}
func row(a domain.Article) articleRow {
	v := a.Snapshot()
	tags, _ := json.Marshal(v.Tags)
	return articleRow{Autosave: v.Autosave, Cover: v.Cover, Summary: v.Summary, Properties: v.Properties, SEOTitle: v.SEOTitle, SEODescription: v.SEODescription, NoIndex: v.NoIndex, CoverPosition: v.CoverPosition, Featured: v.Featured, Closed: v.Closed, PublishedAt: v.PublishedAt, ID: string(v.ID), OrganizationID: string(v.OrganizationID), OwnerID: string(v.OwnerID), EditorID: string(v.EditorID), Title: v.Title, Slug: v.Slug, Body: v.Body, Category: v.Category, Tags: string(tags), Visibility: v.Visibility, Revision: v.Revision, PublishedRevision: v.PublishedRevision, Version: v.Version}
}
func (s *Store) revision(ctx context.Context, r articleRow) error {
	return translate(s.db.From(ctx, "content_revisions").Insert(&revisionRow{Cover: r.Cover, Summary: r.Summary, Properties: r.Properties, SEOTitle: r.SEOTitle, SEODescription: r.SEODescription, NoIndex: r.NoIndex, CoverPosition: r.CoverPosition, Featured: r.Featured, Closed: r.Closed, PublishedAt: r.PublishedAt, ArticleID: r.ID, OrganizationID: r.OrganizationID, OwnerID: r.OwnerID, EditorID: r.EditorID, Title: r.Title, Slug: r.Slug, Body: r.Body, Category: r.Category, Tags: r.Tags, Visibility: r.Visibility, Revision: r.Revision, CreatedAt: time.Now().UTC()}).Err)
}
func (s *Store) Insert(ctx context.Context, a domain.Article) error {
	r := row(a)
	r.CreatedAt = time.Now().UTC()
	r.UpdatedAt = r.CreatedAt
	languages, err := s.Languages(ctx)
	if err != nil {
		return err
	}
	r.SourceLocale = languages.Primary
	if err := s.db.From(ctx, "content_articles").Insert(&r).Err; err != nil {
		return translate(err)
	}
	return s.revision(ctx, r)
}
func (s *Store) Save(ctx context.Context, a domain.Article, previous domain.ArticleState) error {
	expected := previous.Version
	revision := a.Snapshot().Revision != previous.Revision
	r := row(a)
	updates := map[string]any{"autosave": r.Autosave, "cover": r.Cover, "summary": r.Summary, "properties": r.Properties, "seo_title": r.SEOTitle, "seo_description": r.SEODescription, "no_index": r.NoIndex, "cover_position": r.CoverPosition, "featured": r.Featured, "closed": r.Closed, "editor_id": r.EditorID, "title": r.Title, "slug": r.Slug, "body": r.Body, "category": r.Category, "tags": r.Tags, "visibility": r.Visibility, "revision": r.Revision, "published_revision": r.PublishedRevision, "version": r.Version, "updated_at": time.Now().UTC()}
	if !revision {
		if r.PublishedRevision == 0 {
			updates["public_slug"] = nil
		} else {
			updates["public_slug"] = r.Slug
			updates["published_at"] = database.Expr("COALESCE(published_at, ?)", time.Now().UTC())
		}
	}
	result := s.db.From(ctx, "content_articles").Where("organization_id=? AND id=? AND version=?", r.OrganizationID, r.ID, expected).Set(updates)
	if result.Err != nil {
		return translate(result.Err)
	}
	if result.Affected != 1 {
		return application.ErrConflict
	}
	if revision || r.PublishedRevision != previous.PublishedRevision {
		if err := s.db.From(ctx, "content_revisions").
			Where("article_id=? AND revision IN ? AND revision NOT IN ?", r.ID, []int64{previous.Revision, previous.PublishedRevision}, []int64{r.Revision, r.PublishedRevision}).
			Set(map[string]any{"retired_at": time.Now().UTC()}).Err; err != nil {
			return translate(err)
		}
	}
	if r.PublishedRevision != previous.PublishedRevision && r.PublishedRevision > 0 {
		if err := s.syncUses(ctx, r.OrganizationID, r.ID, r.Category, r.Tags); err != nil {
			return err
		}
		if err := s.recordPublication(ctx, r.OrganizationID, "article", r.ID, r.Version); err != nil {
			return err
		}
	}
	if previous.PublishedRevision > 0 && r.PublishedRevision == 0 {
		if err := s.syncUses(ctx, r.OrganizationID, r.ID, "", ""); err != nil {
			return err
		}
		return s.stopTranslations(ctx, "article", r.ID, false)
	}
	if revision {
		if previous.Autosave {
			// Retire only the transient snapshot after the version check succeeds.
			// 版本校验成功后只清理临时快照。
			if err := s.db.From(ctx, "content_revisions").Where("organization_id=? AND article_id=? AND revision=?", r.OrganizationID, r.ID, previous.Revision).Remove().Err; err != nil {
				return translate(err)
			}
		}
		return s.revision(ctx, r)
	}
	return nil
}
func (s *Store) Delete(ctx context.Context, org, id string, version int64) error {
	result := s.db.From(ctx, "content_articles").Where("organization_id=? AND id=? AND version=?", org, id, version).Remove()
	if result.Err != nil {
		return translate(result.Err)
	}
	if result.Affected != 1 {
		return application.ErrConflict
	}
	if err := s.syncUses(ctx, org, id, "", ""); err != nil {
		return err
	}
	return s.stopTranslations(ctx, "article", id, true)
}
func articleView(r articleRow) (application.ArticleView, error) {
	a, err := restore(r)
	if err != nil {
		return application.ArticleView{}, err
	}
	v := a.Snapshot()
	return application.ArticleView{Autosave: v.Autosave, Cover: v.Cover, Summary: v.Summary, Properties: v.Properties, SEOTitle: v.SEOTitle, SEODescription: v.SEODescription, NoIndex: v.NoIndex, CoverPosition: v.CoverPosition, Featured: v.Featured, Closed: v.Closed, PublishedAt: v.PublishedAt, ID: string(v.ID), OrganizationID: string(v.OrganizationID), OwnerID: string(v.OwnerID), EditorID: string(v.EditorID), Title: v.Title, Slug: v.Slug, Body: v.Body, Category: v.Category, Tags: v.Tags, Visibility: v.Visibility, Revision: v.Revision, PublishedRevision: v.PublishedRevision, Version: v.Version}, nil
}
func (s *Store) articles(ctx context.Context, in application.ArticleQuery) *database.Query {
	q := s.db.From(ctx, "content_articles").Where("organization_id=?", in.OrganizationID)
	if in.Role != "owner" && in.Role != "admin" {
		q = q.Where("owner_id=? OR visibility='organization'", in.ActorID)
	}
	if in.Search != "" {
		s.matchArticles(q, in.Search, true, false)
	}
	if in.Category != "" {
		q = q.Where("category=?", in.Category)
	}
	if in.Tag != "" {
		tag, _ := json.Marshal(in.Tag)
		q = q.Where("tags LIKE ? ESCAPE '!'", "%"+escapeLike(string(tag))+"%")
	}
	if in.Status == "changed" {
		q = q.Where("published_revision>0 AND revision>published_revision")
	} else if in.Status == "published" {
		q = q.Where("published_revision>0")
	} else if in.Status == "draft" {
		q = q.Where("published_revision=0")
	}
	return s.sourceFilter(ctx, q, in.OrganizationID, false, in.ReadableGroups)
}
func (s *Store) CountArticles(ctx context.Context, in application.ArticleQuery) (int64, error) {
	var n int64
	err := s.articles(ctx, in).Count(&n)
	return n, err
}
func (s *Store) List(ctx context.Context, in application.ArticleQuery) ([]application.ArticleView, error) {
	q := s.articles(ctx, in)
	if in.Compact {
		// Keep full-text filtering in WHERE without copying every matching body to the API.
		// 保留正文搜索条件，避免把列表中每篇文章的全文传到接口层。
		q = q.Columns(`id, source_locale, organization_id, owner_id, editor_id, title, slug, category, tags, visibility,
            revision, published_revision, version, autosave, cover, cover_position, featured,
            closed, published_at, seo_title, seo_description, no_index, length(body) AS body_length`)
	}
	switch in.Sort {
	case "title":
		q = q.Order("title,id")
	case "published":
		q = q.Order("published_at DESC NULLS LAST,id")
	case "oldest":
		q = q.Order("updated_at ASC,id")
	default:
		q = q.Order("updated_at DESC,id")
	}
	var rows []articleRow
	if err := q.Offset(in.Offset).Limit(in.Limit).All(&rows); err != nil {
		return nil, err
	}
	out := []application.ArticleView{}
	for _, r := range rows {
		v, err := articleView(r)
		if err != nil {
			return nil, err
		}
		v.SourceLocale = r.SourceLocale
		v.BodyLength = r.BodyLength
		// Without readable groups, sourceFilter already excludes every restricted draft.
		// 无可读分组时，sourceFilter 已排除所有带来源限制的草稿。
		if len(in.ReadableGroups) > 0 {
			v.SourceGroups, err = s.SourceGroups(ctx, in.OrganizationID, v.ID, "draft")
			if err != nil {
				return nil, err
			}
		}
		out = append(out, v)
	}
	return out, nil
}
func revisionView(r revisionRow) (application.ArticleView, error) {
	var tags []string
	if err := json.Unmarshal([]byte(r.Tags), &tags); err != nil {
		return application.ArticleView{}, err
	}
	return application.ArticleView{LanguageInfo: application.LanguageInfo{SourceLocale: r.SourceLocale, ResolvedLocale: r.ResolvedLocale}, Cover: r.Cover, Summary: r.Summary, Properties: r.Properties, SEOTitle: r.SEOTitle, SEODescription: r.SEODescription, NoIndex: r.NoIndex, CoverPosition: r.CoverPosition, Featured: r.Featured, Closed: r.Closed, PublishedAt: r.PublishedAt, ID: r.ArticleID, OrganizationID: r.OrganizationID, OwnerID: r.OwnerID, EditorID: r.EditorID, Title: r.Title, Slug: r.Slug, Body: r.Body, Category: r.Category, Tags: tags, Visibility: r.Visibility, Revision: r.Revision}, nil
}
func (s *Store) Revisions(ctx context.Context, in application.ArticleQuery) ([]application.ArticleView, error) {
	var rows []revisionRow
	q := s.db.From(ctx, "content_revisions").Where("organization_id=? AND article_id=?", in.OrganizationID, in.ID)
	if in.Revision != 0 {
		q = q.Where("revision=?", in.Revision)
	}
	if err := q.Order("revision DESC").Offset(in.Offset).Limit(in.Limit).All(&rows); err != nil {
		return nil, err
	}
	out := []application.ArticleView{}
	for _, r := range rows {
		v, err := revisionView(r)
		if err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, nil
}
func escapeLike(value string) string {
	return strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(value)
}
func (s *Store) Published(ctx context.Context, search string, offset, limit int) ([]application.ArticleView, error) {
	return s.Browse(ctx, application.ArticleQuery{Search: search, Offset: offset, Limit: limit}, false, "")
}
func (s *Store) browse(ctx context.Context, in application.ArticleQuery, featured bool, exclude string) ([]application.ArticleView, error) {
	return s.articleResults(ctx, in, featured, exclude, "")
}
func (s *Store) articleResults(ctx context.Context, in application.ArticleQuery, featured bool, exclude, slug string) ([]application.ArticleView, error) {
	search, offset, limit := in.Search, in.Offset, in.Limit
	var rows []revisionRow
	q := s.db.From(ctx, "content_revisions AS r").Join("JOIN content_articles AS a ON a.id=r.article_id AND a.published_revision=r.revision")
	var l application.Languages
	if in.Locale != "" {
		surface := domain.Listing
		switch {
		case slug != "":
			surface = domain.Detail
			q.Where("a.public_slug=?", slug)
		case in.Feed:
			surface = domain.LocalizedFeed
		case in.Expanded:
			surface = domain.ExpandedListing
		}
		var err error
		l, err = s.localized(ctx, q, "article", in.Locale, surface)
		if err != nil {
			return nil, err
		}
	}
	if in.Category != "" {
		q = q.Where("r.category=?", in.Category)
	}
	if in.Tag != "" {
		t, _ := json.Marshal(in.Tag)
		q = q.Where("r.tags LIKE ? ESCAPE '!'", "%"+escapeLike(string(t))+"%")
	}
	if featured {
		q = q.Where("r.featured>0").Order("r.featured ASC")
	}
	if exclude != "" {
		q = q.Where("r.slug<>?", exclude)
	}
	if search != "" {
		s.matchArticles(q, search, false, in.Locale != "")
	}
	q = q.Where("NOT EXISTS (SELECT 1 FROM content_provenance p WHERE p.organization_id = a.organization_id AND p.article_id = a.id AND (p.slot = 'published' OR p.slot = ('revision:' || CAST(r.revision AS TEXT))))")
	articleProjection(q, in)
	if in.Feed && in.Locale != "" {
		q.Order("COALESCE(t.first_published_at,a.published_at) DESC,a.id")
	}
	if err := q.Order("a.published_at DESC,a.id").Offset(offset).Limit(limit).All(&rows); err != nil {
		return nil, err
	}
	out := []application.ArticleView{}
	for _, r := range rows {
		v, err := revisionView(r)
		if err != nil {
			return nil, err
		}
		v.BodyLength = r.BodyLength
		v.RequestedLocale = in.Locale
		if r.FirstPublishedAt != nil {
			v.PublishedAt = r.FirstPublishedAt
		}
		if slug != "" {
			v.AvailableLocales, err = s.available(ctx, l, "article", v.ID, v.SourceLocale, "")
			if err != nil {
				return nil, err
			}
		}
		out = append(out, v)
	}
	return out, nil
}
func (s *Store) publishedBySlug(ctx context.Context, slug string) (application.ArticleView, error) {
	var r revisionRow
	result := s.db.From(ctx, "content_revisions AS r").Join("JOIN content_articles AS a ON a.id=r.article_id AND a.published_revision=r.revision").Where("a.public_slug=?", slug).Where("NOT EXISTS (SELECT 1 FROM content_provenance p WHERE p.organization_id = a.organization_id AND p.article_id = a.id AND (p.slot = 'published' OR p.slot = ('revision:' || CAST(r.revision AS TEXT))))").Columns("r.*,a.published_at,a.source_locale").One(&r)
	if result != nil {
		return application.ArticleView{}, translate(result)
	}
	return revisionView(r)
}
func (s *Store) Site(ctx context.Context) (application.Site, error) {
	var r siteRow
	err := s.db.From(ctx, "content_site").Where("id=1").One(&r)
	if errors.Is(err, database.ErrMissing) {
		return application.Site{HomeBackgroundAssetID: new(""), HomeAnimations: new(true), Discovery: &application.Discovery{}, Title: "inkyla", BrandColor: "#425aef", Theme: "system", Version: 1}, nil
	}
	return application.Site{
		HomeBackgroundAssetID: &r.HomeBackgroundAssetID,
		Discovery:             r.Discovery, FoundedOn: r.FoundedOn,
		HomeMotion:         r.HomeMotion,
		HomeAnimations:     r.HomeAnimations,
		RegistrationClosed: r.RegistrationClosed,
		IcpNumber:          r.IcpNumber,
		PoliceNumber:       r.PoliceNumber,
		Copyright:          r.Copyright,
		Sidebar:            r.Sidebar, Navigation: r.Navigation, BottomLinks: r.BottomLinks,
		SocialLinks: r.SocialLinks,
		FooterLinks: r.FooterLinks,
		Avatar:      r.Avatar, Nickname: r.Nickname, Bio: r.Bio, Slogan: r.Slogan, Subtitle: r.Subtitle, Announcement: r.Announcement, Github: r.Github, Website: r.Website, Closed: r.Closed, Icon: r.Icon, Title: r.Title, Description: r.Description, LogoAssetID: r.LogoAssetID, BrandColor: r.BrandColor, Theme: r.Theme, SEOTitle: r.SEOTitle, SEODescription: r.SEODescription, ShareImageAssetID: r.ShareImageAssetID, Version: r.Version}, err
}
func (s *Store) SaveSite(ctx context.Context, in application.Site) error {
	if in.FooterLinks == nil {
		in.FooterLinks = []application.FooterLink{}
	}
	r := s.db.From(ctx, "content_site").Insert(&siteRow{
		HomeBackgroundAssetID: in.HomeBackgroundID(),
		Discovery:             in.Discovery, FoundedOn: in.FoundedOn,
		HomeMotion:         in.HomeMotion,
		HomeAnimations:     in.HomeAnimations,
		RegistrationClosed: in.RegistrationClosed,
		IcpNumber:          in.IcpNumber,
		PoliceNumber:       in.PoliceNumber,
		Copyright:          in.Copyright,
		Sidebar:            in.Sidebar, Navigation: in.Navigation, BottomLinks: in.BottomLinks,
		SocialLinks: in.SocialLinks,
		FooterLinks: in.FooterLinks,
		Avatar:      in.Avatar, Nickname: in.Nickname, Bio: in.Bio, Slogan: in.Slogan, Subtitle: in.Subtitle, Announcement: in.Announcement, Github: in.Github, Website: in.Website, Closed: in.Closed, Icon: in.Icon, ID: 1, Title: in.Title, Description: in.Description, LogoAssetID: in.LogoAssetID, BrandColor: in.BrandColor, Theme: in.Theme, SEOTitle: in.SEOTitle, SEODescription: in.SEODescription, ShareImageAssetID: in.ShareImageAssetID, Version: in.Version + 1}, es.ConflictColumns("id"), database.ReplaceColumns("discovery", "home_motion", "home_animations", "registration_closed", "founded_on", "icp_number", "police_number", "copyright", "sidebar", "navigation", "bottom_links", "footer_links", "social_links", "avatar", "nickname", "bio", "slogan", "subtitle", "announcement", "github", "website", "closed", "icon", "title", "description", "logo_asset_id", "brand_color", "theme", "seo_title", "seo_description", "share_image_asset_id", "home_background_asset_id", "version"), es.UpdateWhere(es.EQ("version", in.Version)))
	if r.Err != nil {
		return translate(r.Err)
	}
	if r.Affected != 1 {
		return application.ErrConflict
	}
	return nil
}

func (s *Store) ExpireRevisions(ctx context.Context, cutoff time.Time) error {
	return s.db.Exec(ctx, `DELETE FROM content_revisions WHERE (article_id,revision) IN (
		SELECT r.article_id,r.revision FROM content_revisions r
		JOIN content_articles a ON a.id=r.article_id
		WHERE r.retired_at <= ? AND r.revision NOT IN (a.revision,a.published_revision)
		ORDER BY r.retired_at LIMIT 500)`, cutoff)
}

func (s *Store) DeleteRevisions(ctx context.Context, org, id string, revisions []int64) error {
	result := s.db.From(ctx, "content_revisions").Where("organization_id=? AND article_id=? AND revision IN ?", org, id, revisions).Remove()
	if result.Err != nil {
		return translate(result.Err)
	}
	if result.Affected != int64(len(revisions)) {
		return application.ErrNotFound
	}
	return nil
}

func (s *Store) Titles(ctx context.Context, org string, articles, pages []string) (application.ResourceTitles, error) {
	var rows []struct{ ID, Slug, Title string }
	titles := application.ResourceTitles{Articles: make(map[string]string), Pages: make(map[string]string)}
	if len(articles) > 0 {
		var ids, slugs []string
		for _, target := range articles {
			if domain.ValidArticleID(target) {
				ids = append(ids, target)
			} else {
				slugs = append(slugs, target)
			}
		}
		if err := s.articles(ctx, application.ArticleQuery{OrganizationID: org, Role: "owner"}).Columns("id,slug,title").Where("id IN ? OR slug IN ?", ids, slugs).All(&rows); err != nil {
			return application.ResourceTitles{}, err
		}
		for _, r := range rows {
			titles.Articles[r.ID] = r.Title
			titles.Articles[r.Slug] = r.Title
		}
	}
	if len(pages) > 0 {
		if err := s.pageQuery(ctx).Columns("p.id,r.slug,r.title").Where("p.organization_id=? AND (p.id IN ? OR r.slug IN ?) AND p.revision=r.revision", org, pages, pages).All(&rows); err != nil {
			return application.ResourceTitles{}, err
		}
		for _, r := range rows {
			titles.Pages[r.ID] = r.Title
			titles.Pages[r.Slug] = r.Title
		}
	}
	return titles, nil
}
