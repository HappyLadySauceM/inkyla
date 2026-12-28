package infrastructure

import (
	"context"
	"encoding/json"
	es "entgo.io/ent/dialect/sql"
	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"time"
)

func (s *Store) Terms(ctx context.Context) ([]application.Term, error) {
	rows := []application.Term{}
	err := s.db.From(ctx, "content_terms").Order("kind,name").All(&rows)
	return rows, err
}
func (s *Store) SaveTerm(ctx context.Context, v application.Term, action application.TermAction) error {
	return s.db.Atomic(ctx, func(tx *database.DB) error {
		store := NewStore(tx)
		locale, err := store.lockLanguage(ctx)
		if err != nil {
			return err
		}
		refresh := func() error { return store.refreshTerm(ctx, "", v.Kind, v.Slug, locale) }
		q := tx.From(ctx, "content_terms")
		if action == application.CreateTerm {
			if e := translate(q.Insert((*termRow)(&v)).Err); e != nil {
				return e
			}
			return refresh()
		}
		q = q.Where("kind=? AND slug=?", v.Kind, v.Slug)
		var result database.Change
		if action == application.DeleteTerm {
			var n int64
			refs := tx.From(ctx, "content_articles a").Join("JOIN content_revisions r ON a.id=r.article_id AND (a.revision=r.revision OR a.published_revision=r.revision)")
			if v.Kind == "categories" {
				refs = refs.Where("r.category=?", v.Slug)
			} else {
				tag, _ := json.Marshal(v.Slug)
				refs = refs.Where("r.tags LIKE ?", "%"+string(tag)+"%")
			}
			if err := refs.Count(&n); err != nil {
				return err
			}
			if n != 0 {
				return application.ErrConflict
			}
			result = q.Remove()
		} else if action == application.UpdateTerm {
			result = q.Set(map[string]any{"name": v.Name, "color": v.Color, "icon": v.Icon, "priority": v.Priority})
		} else {
			return application.ErrInvalid
		}
		if result.Err != nil {
			return translate(result.Err)
		}
		if result.Affected == 0 {
			return application.ErrNotFound
		}
		return refresh()
	})
}
func (s *Store) Comments(ctx context.Context, slug string, offset int) ([]application.Comment, error) {
	rows := []application.Comment{}
	q := s.db.From(ctx, "content_comments")
	if slug != "" {
		post, err := s.PublishedBySlug(ctx, slug)
		if err != nil {
			return nil, err
		}
		q = q.Where("article_id=? AND status='approved'", post.ID)
	}
	err := q.Order("created_at DESC,id").Limit(50).Offset(offset).All(&rows)
	return rows, err
}

// AddComment serializes submissions with publication changes and repeated messages.
// AddComment 在文章锁内核对公开版本、评论开关与重复留言。
func (s *Store) AddComment(ctx context.Context, slug string, v application.Comment) error {
	return s.db.Atomic(ctx, func(tx *database.DB) error {
		var a articleRow
		if err := tx.From(ctx, "content_articles").Lock(es.LockUpdate).Where("public_slug=?", slug).One(&a); err != nil {
			return translate(err)
		}
		store := NewStore(tx)
		post, err := store.PublishedBySlug(ctx, slug)
		if err != nil {
			return err
		}
		site, err := store.Site(ctx)
		if err != nil {
			return err
		}
		if site.Closed || post.Closed {
			return application.ErrForbidden
		}
		v.ArticleID = post.ID
		var n int64
		if err = tx.From(ctx, "content_comments").Where("article_id=? AND body=? AND created_at>?", v.ArticleID, v.Body, v.CreatedAt.Add(-time.Minute)).Count(&n); err != nil {
			return err
		}
		if n > 0 {
			return application.ErrConflict
		}
		row := commentRow{ID: v.ID, ArticleID: v.ArticleID, AuthorID: v.AuthorID, Nickname: v.Nickname, Body: v.Body, Status: v.Status, Reply: v.Reply, CreatedAt: v.CreatedAt}
		return tx.From(ctx, "content_comments").Insert(&row).Err
	})
}
func (s *Store) Moderate(ctx context.Context, id, status, reply string) error {
	q := s.db.From(ctx, "content_comments").Where("id=?", id)
	var result database.Change
	if status == "delete" {
		result = q.Remove()
	} else {
		result = q.Set(map[string]any{"status": status, "reply": reply})
	}
	if result.Err != nil {
		return result.Err
	}
	if result.Affected != 1 {
		return application.ErrNotFound
	}
	return nil
}

type termRow struct {
	Color    string
	Icon     string
	Priority int
	Kind     string
	Slug     string
	Name     string
}

type commentRow struct {
	AuthorID  string
	ID        string
	ArticleID string
	Nickname  string
	Body      string
	Status    string
	Reply     string
	CreatedAt time.Time
}

// Overview reads only metadata. Trends use first publication dates and term counts include drafts.
// Overview 仅读取元数据，按首次发布时间统计趋势，分类计数包含草稿。
func (s *Store) Overview(ctx context.Context, org string) (application.Dashboard, error) {
	d := application.Dashboard{Trend: map[string]int{}, Categories: map[string]int{}, Tags: map[string]int{}}
	err := s.db.Atomic(ctx, func(tx *database.DB) error {
		store := NewStore(tx)
		q := store.sourceFilter(ctx, tx.From(ctx, "content_articles"), org, false, nil).Where("content_articles.organization_id=?", org)
		var rows []struct {
			PublishedAt       *time.Time
			PublishedRevision int64
			Category, Tags    string
		}
		if err := q.Columns("content_articles.published_at,content_articles.published_revision,content_articles.category,content_articles.tags").All(&rows); err != nil {
			return err
		}
		for _, v := range rows {
			d.Categories[v.Category]++
			var tags []string
			if err := json.Unmarshal([]byte(v.Tags), &tags); err != nil {
				return err
			}
			for _, tag := range tags {
				d.Tags[tag]++
			}
			if v.PublishedRevision == 0 {
				d.Drafts++
				continue
			}
			d.Published++
			if v.PublishedAt != nil && v.PublishedAt.After(time.Now().AddDate(0, 0, -91)) {
				d.Trend[v.PublishedAt.UTC().Format("2006-01-02")]++
			}
		}
		if err := tx.From(ctx, "content_friend_links").Where("status=?", "pending").Count(&d.PendingLinks); err != nil {
			return err
		}
		return store.comments(ctx, org, "pending").Count(&d.Pending)
	})
	return d, err
}
func (s *Store) comments(ctx context.Context, org, status string) *database.Query {
	q := s.db.From(ctx, "content_comments AS c").Join("JOIN content_articles ON c.article_id=content_articles.id").Where("content_articles.organization_id=?", org)
	if status != "" {
		q = q.Where("c.status=?", status)
	}
	return s.sourceFilter(ctx, q, org, false, nil)
}
func (s *Store) CommentPage(ctx context.Context, org, status string, offset, limit int) ([]application.Comment, int64, error) {
	rows := []application.Comment{}
	var total int64
	if err := s.comments(ctx, org, status).Count(&total); err != nil {
		return nil, 0, err
	}
	err := s.comments(ctx, org, status).Columns("c.*,content_articles.title").Order("c.created_at DESC,c.id").Offset(offset).Limit(limit).All(&rows)
	return rows, total, err
}
