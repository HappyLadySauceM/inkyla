package application

import (
	"context"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	media "github.com/HappyLadySauceM/inkyla/internal/media/contracts"
	"github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
	"strconv"
	"strings"
)

// Create records the first revision together with its article.
// Create 将首个版本与文章一同保存。
func (s *Service) Create(ctx context.Context, in ArticleCommand) (ArticleView, error) {
	var sources []string
	id, err := cryptoutil.NewID()
	if err != nil {
		return ArticleView{}, err
	}
	if in.Visibility == "" {
		in.Visibility = "organization"
	}
	a, err := domain.NewArticle(domain.ArticleState{Autosave: in.Autosave, ID: domain.ArticleID(id), OrganizationID: domain.OrganizationID(in.OrganizationID), OwnerID: domain.PrincipalID(in.ActorID), EditorID: domain.PrincipalID(in.ActorID), Title: strings.TrimSpace(in.Title), Slug: in.Slug, Body: in.Body, Category: in.Category, Tags: in.Tags, Visibility: in.Visibility})
	if err != nil {
		return ArticleView{}, err
	}
	if err = a.SetSearch(in.SEOTitle, in.SEODescription, in.NoIndex); err != nil {
		return ArticleView{}, err
	}
	if err = a.SetProperties(in.Properties); err != nil {
		return ArticleView{}, err
	}
	if err = a.Presentation(in.Cover, in.CoverPosition, in.Summary, in.Featured, in.Closed); err != nil {
		return ArticleView{}, err
	}
	err = s.work.Within(ctx, func(tx Transaction) error {
		if _, err := membership(ctx, tx, in.OrganizationID, in.ActorID); err != nil {
			return err
		}
		if err := tx.Articles.Insert(ctx, a); err != nil {
			return err
		}
		if err := addSources(ctx, tx, in.OrganizationID, in.ActorID, id, "draft", in.SourceGroups); err != nil {
			return err
		}
		if err := articleReferences(ctx, tx, in.ActorID, a, "revision:1", false); err != nil {
			return err
		}
		var e error
		sources, e = tx.Articles.SourceGroups(ctx, in.OrganizationID, id, "draft")
		if e != nil {
			return e
		}
		return tx.Audit.Record(ctx, AuditRecord{in.OrganizationID, in.ActorID, "content.created", id})
	})
	if err != nil {
		return ArticleView{}, err
	}
	out := view(a)
	out.SourceGroups = sources
	return out, nil
}

// Get returns the current draft only after membership and resource checks.
// Get 在成员及资源权限检查后返回当前草稿。
func (s *Service) Get(ctx context.Context, in ArticleQuery) (ArticleView, error) {
	var out ArticleView
	err := s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "read")
		if err == nil {
			out = view(a)
			out.SourceLocale, err = tx.Articles.SourceLocale(ctx, "article", in.ID)
			if err != nil {
				return err
			}
			out.SourceGroups, err = tx.Articles.SourceGroups(ctx, in.OrganizationID, in.ID, "draft")
		}
		return err
	})
	if err != nil {
		return ArticleView{}, err
	}
	return out, nil
}

// List applies resource visibility before bounded pagination.
// List 在有界分页前应用资源可见性。
func (s *Service) List(ctx context.Context, in ArticleQuery) ([]ArticleView, error) {
	if in.Offset < 0 || len(in.Search) > 200 || len(in.Category) > 100 || len(in.Tag) > 100 || (in.Status != "" && in.Status != "published" && in.Status != "draft") {
		return nil, ErrInvalid
	}
	if in.Limit == 0 {
		in.Limit = 50
	}
	if in.Limit < 1 || in.Limit > 100 {
		return nil, ErrInvalid
	}
	var out []ArticleView
	err := s.work.Within(ctx, func(tx Transaction) error {
		role, err := membership(ctx, tx, in.OrganizationID, in.ActorID)
		if err != nil {
			return err
		}
		in.Role = role
		in.ReadableGroups, err = readableGroups(ctx, tx, in.OrganizationID, in.ActorID)
		if err != nil {
			return err
		}
		out, err = tx.Articles.List(ctx, in)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// Revise uses compare-and-swap; failure leaves the current and published revisions unchanged.
// Revise 使用比较并交换；失败时当前版本和发布版本均保持不变。
func (s *Service) Revise(ctx context.Context, in ArticleCommand) (ArticleView, error) {
	var out ArticleView
	err := s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "edit")
		if err != nil {
			return err
		}
		old := a.Snapshot()
		if err = a.Revise(domain.PrincipalID(in.ActorID), in.ExpectedRevision, in.Title, in.Slug, in.Body, in.Category, in.Tags, in.Visibility, in.Autosave); err != nil {
			return err
		}
		if err = a.SetSearch(in.SEOTitle, in.SEODescription, in.NoIndex); err != nil {
			return err
		}
		if err = a.SetProperties(in.Properties); err != nil {
			return err
		}
		if err = a.Presentation(in.Cover, in.CoverPosition, in.Summary, in.Featured, in.Closed); err != nil {
			return err
		}
		if err = tx.Articles.Save(ctx, a, old); err != nil {
			return err
		}
		if err = clearRevisionMedia(ctx, tx, in.OrganizationID, in.ActorID, in.ID, old.Revision); err != nil {
			return err
		}
		if err = addSources(ctx, tx, in.OrganizationID, in.ActorID, in.ID, "draft", in.SourceGroups); err != nil {
			return err
		}
		if err = articleReferences(ctx, tx, in.ActorID, a, "revision:"+strconv.FormatInt(a.Snapshot().Revision, 10), false); err != nil {
			return err
		}
		if err = tx.Audit.Record(ctx, AuditRecord{in.OrganizationID, in.ActorID, "content.revised", in.ID}); err != nil {
			return err
		}
		out = view(a)
		out.SourceGroups, err = tx.Articles.SourceGroups(ctx, in.OrganizationID, in.ID, "draft")
		return err
	})
	if err != nil {
		return ArticleView{}, err
	}
	return out, nil
}

// Delete removes an authorized article and its dependent history atomically.
// Delete 原子删除经过授权的文章及其从属历史。
func (s *Service) Delete(ctx context.Context, in PublishCommand) error {
	return s.work.Within(ctx, func(tx Transaction) error {
		a, err := loadAuthorized(ctx, tx, in.OrganizationID, in.ID, in.ActorID, "delete")
		if err != nil {
			return err
		}
		if in.ExpectedVersion < 1 {
			return ErrInvalid
		}
		if in.ExpectedVersion != a.Snapshot().Version {
			return ErrConflict
		}
		if err = tx.Articles.Delete(ctx, in.OrganizationID, in.ID, in.ExpectedVersion); err != nil {
			return err
		}
		if err = tx.Media.Remove(ctx, in.OrganizationID, "article", in.ID); err != nil {
			return err
		}
		return tx.Audit.Record(ctx, AuditRecord{in.OrganizationID, in.ActorID, "content.deleted", in.ID})
	})
}

func articleReferences(ctx context.Context, tx Transaction, actor string, a domain.Article, slot string, public bool) error {
	state := a.Snapshot()
	org, id := string(state.OrganizationID), string(state.ID)
	groups, e := inheritedSources(ctx, tx, org, actor, id, state.Body, nil)
	if e != nil {
		return e
	}
	if public && len(groups) > 0 {
		return ErrForbidden
	}
	if !public {
		if e = addSources(ctx, tx, org, actor, id, "draft", groups); e != nil {
			return e
		}
	}
	if e = addSources(ctx, tx, org, actor, id, slot, groups); e != nil {
		return e
	}
	var covers []string
	if state.Cover != "" {
		covers = []string{state.Cover}
	}
	if err := tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: org, ActorID: actor, Kind: "article", ConsumerID: id, Slot: slot + ":cover", AssetIDs: covers, Public: public, RequireImage: true}); err != nil {
		return err
	}
	return tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: org, ActorID: actor, Kind: "article", ConsumerID: id, Slot: slot, AssetIDs: media.IDs(state.Body), Public: public})
}

func pageQuery(in ArticleQuery) (ArticleQuery, error) {
	if in.Limit == 0 {
		in.Limit = 50
	}
	if in.Offset < 0 || in.Limit < 1 || in.Limit > 100 {
		return in, ErrInvalid
	}
	return in, nil
}

// Titles resolves current draft titles for a bounded set of owner-visible resources.
// Titles 批量查询站主可见资源的当前草稿标题。
func (s *Service) Titles(ctx context.Context, o PageOwner, articles, pages []string) (ResourceTitles, error) {
	if len(articles)+len(pages) > 100 {
		return ResourceTitles{}, ErrInvalid
	}
	var titles ResourceTitles
	err := s.withPageOwner(ctx, o, func(tx Transaction) error {
		var e error
		titles, e = tx.Articles.Titles(ctx, o.Org, articles, pages)
		return e
	})
	return titles, err
}
