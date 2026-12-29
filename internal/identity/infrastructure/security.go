package infrastructure

import (
	"context"
	"encoding/json"
	app "github.com/HappyLadySauceM/inkyla/internal/identity/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"time"
)

type setting struct {
	Name    string
	Body    string
	Version int64
}

func (s *Store) LoadSetting(ctx context.Context, k string, out any) (int64, error) {
	var row setting
	e := s.db.From(ctx, "identity_settings").Where("name=?", k).One(&row)
	if e == database.ErrMissing {
		return 0, nil
	}
	if e != nil {
		return 0, e
	}
	return row.Version, json.Unmarshal([]byte(row.Body), out)
}
func (s *Store) SaveSetting(ctx context.Context, k string, in any, v int64) error {
	b, e := json.Marshal(in)
	if e != nil {
		return e
	}
	q := s.db
	row := setting{k, string(b), v + 1}
	if v == 0 {
		return conflict(q.From(ctx, "identity_settings").Insert(&row).Err)
	}
	r := q.From(ctx, "identity_settings").Where("name=? AND version=?", k, v).SetFields(&row)
	if r.Err != nil {
		return r.Err
	}
	if r.Affected == 0 {
		return app.ErrConflict
	}
	return nil
}

type eventRow struct {
	ID        string
	UserID    string
	IP        string
	Device    string
	Kind      string
	Level     string
	Detail    string
	Actor     string
	Created   int64
	UntilAt   int64
	SessionID string
	DeviceKey string
}

func (s *Store) RecordEvent(ctx context.Context, v app.SecurityEvent, days int) error {
	row := eventRow(v)
	db := s.db
	if e := db.From(ctx, "identity_security_events").Insert(&row).Err; e != nil {
		return e
	}
	return db.From(ctx, "identity_security_events").Where("id IN (?)", db.From(ctx, "identity_security_events").Columns("id").Where("created < ? AND until_at <= ?", v.Created-int64(days)*86400, v.Created).Limit(100)).Remove().Err
}
func (s *Store) Events(ctx context.Context, f app.EventFilter) ([]app.SecurityEvent, error) {
	q := s.db.From(ctx, "identity_security_events")
	if f.User != "" {
		q = q.Where("user_id=?", f.User)
	}
	if f.Active {
		q = q.Where("until_at>?", time.Now().Unix())
	}
	if f.Kind != "" {
		q = q.Where("kind=?", f.Kind)
	}
	if f.IP != "" {
		q = q.Where("ip=?", f.IP)
	}
	if f.Query != "" {
		q = q.Where("ip=? OR user_id=? OR user_id IN (?)", f.Query, f.Query, s.db.From(ctx, "users").Columns("CAST(id AS text)").Where("username=?", f.Query))
	}
	out := []app.SecurityEvent{}
	if f.Limit == 0 {
		f.Limit = 50
	}
	e := q.Order("created DESC,id DESC").Offset(f.Offset).Limit(f.Limit).All(&out)
	return out, e
}
func (s *Store) Overview(ctx context.Context) (map[string]int64, error) {
	now := time.Now().Unix()
	out := map[string]int64{}
	var rows []struct {
		Kind   string
		Total  int64
		Active int64
	}
	e := s.db.From(ctx, "identity_security_events").Columns("kind,count(*) AS total,sum(case when until_at>? then 1 else 0 end) AS active", now).Where("created>=? OR until_at>?", now-86400, now).Group("kind").All(&rows)
	for _, r := range rows {
		out[r.Kind] = r.Total
		if r.Kind == "source" || r.Kind == "manual" {
			out["ips"] += r.Active
		} else {
			out["locks"] += r.Active
		}
	}
	return out, e
}
func (s *Store) Blocked(ctx context.Context, ip string) (int64, error) {
	var end int64
	e := s.db.From(ctx, "identity_security_events").Columns("COALESCE(MAX(until_at),0)").Where("kind='manual' AND ip=? AND until_at>?", ip, time.Now().Unix()).Scan(&end)
	return end, e
}
func (s *Store) Restriction(ctx context.Context, id string) (app.SecurityEvent, error) {
	var r eventRow
	e := s.db.From(ctx, "identity_security_events").Where("id=? AND until_at>?", id, time.Now().Unix()).One(&r)
	return app.SecurityEvent(r), missing(e)
}
func (s *Store) Release(ctx context.Context, id, uid string) error {
	q := s.db.From(ctx, "identity_security_events").Where("until_at>?", time.Now().Unix())
	if id != "" {
		q = q.Where("id=?", id)
	} else {
		q = q.Where("user_id=?", uid)
	}
	return q.Set(map[string]any{"until_at": 0}).Err
}
func (s *Store) SessionEvents(ctx context.Context, ids []string) ([]app.SecurityEvent, error) {
	var out []app.SecurityEvent
	e := s.db.From(ctx, "identity_security_events").Where("session_id IN ?", ids).Order("created DESC").All(&out)
	return out, e
}
func (s *Store) KnownDevice(ctx context.Context, id, key string) (bool, error) {
	var n int64
	e := s.db.From(ctx, "identity_security_events").Where("user_id=? AND device_key=? AND kind='login'", id, key).Count(&n)
	return n > 0, e
}
func (s *Store) Affected(ctx context.Context, off, on []string) (int64, error) {
	var n int64
	q := s.db.From(ctx, "external_identities").Where("provider IN ? AND user_id NOT IN (?)", off, s.db.From(ctx, "password_credentials").Columns("user_id"))
	if len(on) > 0 {
		q = q.Where("user_id NOT IN (?)", s.db.From(ctx, "external_identities").Columns("user_id").Where("provider IN ?", on))
	}
	e := q.Columns("COUNT(DISTINCT user_id)").Scan(&n)
	return n, e
}
