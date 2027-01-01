package application

import (
	"context"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	organization "github.com/HappyLadySauceM/inkyla/internal/organization/contracts"
)

type Service struct {
	AllowFeature func(string) bool
	ExtendPage   PageExtension
	work         UnitOfWork
	public       PublicReader
}

// New binds an explicit transaction coordinator and the public read port.
// New 绑定显式事务协调器及公开读取端口。
func New(work UnitOfWork, public PublicReader) *Service { return &Service{work: work, public: public} }
func view(a domain.Article) ArticleView {
	s := a.Snapshot()
	return ArticleView{Autosave: s.Autosave, Cover: s.Cover, Summary: s.Summary, Properties: s.Properties, SEOTitle: s.SEOTitle, SEODescription: s.SEODescription, NoIndex: s.NoIndex, CoverPosition: s.CoverPosition, Featured: s.Featured, Closed: s.Closed, PublishedAt: s.PublishedAt, ID: string(s.ID), OrganizationID: string(s.OrganizationID), OwnerID: string(s.OwnerID), EditorID: string(s.EditorID), Title: s.Title, Slug: s.Slug, Body: s.Body, Category: s.Category, Tags: s.Tags, Visibility: s.Visibility, Revision: s.Revision, PublishedRevision: s.PublishedRevision, Version: s.Version}
}
func membership(ctx context.Context, tx Transaction, org, actor string) (string, error) {
	if !domain.ValidArticleID(org) || !domain.ValidArticleID(actor) {
		return "", ErrInvalid
	}
	m, err := tx.Memberships.Membership(ctx, organization.MembershipRequest{OrganizationID: org, UserID: actor})
	return m.Role, err
}
func loadAuthorized(ctx context.Context, tx Transaction, org, id, actor, action string) (domain.Article, error) {
	if !domain.ValidArticleID(id) {
		return domain.Article{}, ErrInvalid
	}
	role, err := membership(ctx, tx, org, actor)
	if err != nil {
		return domain.Article{}, err
	}
	a, err := tx.Articles.Load(ctx, org, id)
	if err != nil {
		return a, err
	}
	if !a.CanAccess(actor, role, action) {
		return a, ErrForbidden
	}
	if err = checkSources(ctx, tx, org, actor, id, "draft"); err != nil {
		return domain.Article{}, err
	}
	return a, nil
}
