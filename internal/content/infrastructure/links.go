package infrastructure

import (
	"context"
	es "entgo.io/ent/dialect/sql"
	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"time"
)

type friendRow struct {
	ID          string
	Name        string
	URL         string
	Avatar      string
	Description string
	Category    string
	Priority    int
	Status      string
	Version     int64
	CreatedAt   time.Time
}

func friendRecord(v application.FriendLink) friendRow {
	return friendRow{ID: v.ID, Name: v.Name, URL: v.URL, Avatar: v.Avatar, Description: v.Description, Category: v.Category, Priority: v.Priority, Status: v.Status, Version: v.Version, CreatedAt: v.CreatedAt}
}

func (s *Store) friends(ctx context.Context) *database.Query {
	return s.db.From(ctx, "content_friend_links")
}
func (s *Store) FriendLinks(ctx context.Context, status string) ([]application.FriendLink, error) {
	rows := []application.FriendLink{}
	q := s.friends(ctx)
	if status != "" {
		q = q.Where("status=?", status)
	}
	err := q.Order("priority DESC,created_at DESC,id").All(&rows)
	return rows, err
}
func (s *Store) Friend(ctx context.Context, id string) (application.FriendLink, error) {
	var v application.FriendLink
	err := s.friends(ctx).Where("id=?", id).One(&v)
	return v, translate(err)
}
func linkResult(r database.Change) error {
	if r.Err != nil {
		return translate(r.Err)
	}
	if r.Affected != 1 {
		return application.ErrConflict
	}
	return nil
}
func (s *Store) CreateFriend(ctx context.Context, v application.FriendLink) error {
	row := friendRecord(v)
	return linkResult(s.friends(ctx).Insert(&row, es.DoNothing()))
}
func (s *Store) UpdateFriend(ctx context.Context, v application.FriendLink) error {
	row := friendRecord(v)
	return linkResult(s.friends(ctx).Where("id=? AND version=?", v.ID, v.Version-1).SetFields(&row, "name", "url", "description", "avatar", "category", "priority", "status", "version"))
}
func (s *Store) DeleteFriend(ctx context.Context, id string, version int64) error {
	return linkResult(s.friends(ctx).Where("id=? AND version=?", id, version).Remove())
}
