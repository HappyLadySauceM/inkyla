// Package infrastructure persists attachment-owned metadata and immutable byte locations.
// Package infrastructure 持久化附件自有元数据和不可变字节位置。
package infrastructure

import (
	"context"
	"encoding/json"
	es "entgo.io/ent/dialect/sql"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/media/application"
	"github.com/HappyLadySauceM/inkyla/internal/media/domain"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"strings"
	"time"
)

type assetRow struct {
	ID                                                                       string
	OrganizationID, OwnerID, Name, MIME, Kind, Visibility, ObjectKey, Digest string
	Size, Generation                                                         int64
}

type poolRow struct {
	OrganizationID                         string
	UsedBytes, ReservedBytes, StagingBytes int64
}

type uploadRow struct {
	ID                                                       string
	ActorID, OrganizationID, AssetID, Name, ObjectKey, State string
	Size, Delta, StagingSize, ExpectedGeneration             int64
	ConfirmPublicReplacement                                 bool
	TextEdit                                                 bool
	ExpiresAt                                                time.Time
	Digest, MIME, Kind                                       string
	SourceGroups                                             string
}

type objectRow struct {
	ObjectKey      string
	OrganizationID string
	StagingCharge  int64
	RetiredAt      *time.Time
}

type referenceRow struct {
	OrganizationID, Kind, ConsumerID, Slot, AssetID string
	Public                                          bool
}

type Store struct{ db *database.DB }

func NewStore(db *database.DB) *Store { return &Store{db} }
func wrap(err error) error {
	if errors.Is(err, database.ErrMissing) {
		return application.ErrNotFound
	}
	return err
}
func changed(result database.Change) error {
	if result.Err != nil {
		return result.Err
	}
	if result.Affected != 1 {
		return application.ErrConflict
	}
	return nil
}
func fromRow(r assetRow) (domain.Asset, error) {
	return domain.New(domain.AssetState{ID: r.ID, OrganizationID: r.OrganizationID, OwnerID: r.OwnerID, Name: r.Name, MIME: r.MIME, Kind: r.Kind, Visibility: r.Visibility, ObjectKey: r.ObjectKey, Digest: r.Digest, Size: r.Size, Generation: r.Generation})
}
func toRow(a domain.Asset) assetRow {
	s := a.Snapshot()
	return assetRow{ID: s.ID, OrganizationID: s.OrganizationID, OwnerID: s.OwnerID, Name: s.Name, MIME: s.MIME, Kind: s.Kind, Visibility: s.Visibility, ObjectKey: s.ObjectKey, Digest: s.Digest, Size: s.Size, Generation: s.Generation}
}
func (s *Store) LockPool(ctx context.Context, org string) error {
	db := s.db
	if e := db.From(ctx, "media_pools").Insert(&poolRow{OrganizationID: org}, es.DoNothing()).Err; e != nil {
		return e
	}
	var p poolRow
	return db.From(ctx, "media_pools").Lock(es.LockUpdate).Where("organization_id = ?", org).One(&p)
}
func (s *Store) Load(ctx context.Context, org, id string) (domain.Asset, error) {
	var r assetRow
	q := s.db.From(ctx, "media_assets").Where("id = ?", id)
	if org != "" {
		q = q.Where("organization_id = ?", org)
	}
	if e := q.One(&r); e != nil {
		return domain.Asset{}, wrap(e)
	}
	return fromRow(r)
}
func (s *Store) readable(ctx context.Context, q application.Query) *database.Query {
	db := s.db.From(ctx, "media_assets").Where("organization_id = ?", q.OrganizationID)
	if q.ArticleID != "" {
		db = db.Where("id IN (?)", s.db.From(ctx, "media_references").Columns("asset_id").Where("organization_id=? AND kind='article' AND consumer_id=?", q.OrganizationID, q.ArticleID))
	}
	if q.IDs != nil {
		db = db.Where("id IN ?", q.IDs)
	}
	if !q.IncludeAll {
		db = db.Where("visibility = ? OR owner_id = ?", "public", q.ActorID)
	}
	if q.Search != "" {
		term := strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(strings.ToLower(q.Search))
		db = db.Where("LOWER(name) LIKE ? ESCAPE '!'", "%"+term+"%")
	}
	if q.Kind != "" {
		db = db.Where("kind = ?", q.Kind)
	}
	if q.Visibility != "" {
		db = db.Where("visibility = ?", q.Visibility)
	}
	restricted := s.db.From(ctx, "media_provenance").Columns("1").Where("media_provenance.organization_id = media_assets.organization_id AND media_provenance.asset_id = media_assets.id")
	if len(q.ReadableGroups) > 0 {
		restricted = restricted.Where("group_id NOT IN ?", q.ReadableGroups)
	}
	return db.Where("NOT EXISTS (?)", restricted)
}
func (s *Store) List(ctx context.Context, q application.Query) ([]domain.Asset, error) {
	db := s.readable(ctx, q)
	var rows []assetRow
	if e := db.Order("id ASC").Offset(q.Offset).Limit(q.Limit).All(&rows); e != nil {
		return nil, e
	}
	items := make([]domain.Asset, 0, len(rows))
	for _, r := range rows {
		a, e := fromRow(r)
		if e != nil {
			return nil, e
		}
		items = append(items, a)
	}
	return items, nil
}
func (s *Store) Insert(ctx context.Context, a domain.Asset) error {
	r := toRow(a)
	return s.db.From(ctx, "media_assets").Insert(&r).Err
}
func (s *Store) Save(ctx context.Context, a domain.Asset, expected int64) error {
	r := toRow(a)
	return changed(s.db.From(ctx, "media_assets").Where("id = ? AND organization_id = ? AND generation = ?", r.ID, r.OrganizationID, expected).SetFields(&r))
}
func (s *Store) Delete(ctx context.Context, org, id string, expected int64) error {
	a, e := s.Load(ctx, org, id)
	if e != nil {
		return e
	}
	state := a.Snapshot()
	db := s.db
	if e = changed(db.From(ctx, "media_assets").Where("id = ? AND organization_id = ? AND generation = ?", id, org, expected).Remove()); e != nil {
		return e
	}
	if e = db.From(ctx, "media_pools").Where("organization_id = ?", org).Set(map[string]any{"used_bytes": database.Expr("used_bytes - ?", state.Size), "staging_bytes": database.Expr("staging_bytes + ?", state.Size)}).Err; e != nil {
		return e
	}
	return db.From(ctx, "media_objects").Where("object_key = ?", state.ObjectKey).Set(map[string]any{"retired_at": time.Now().UTC(), "staging_charge": state.Size}).Err
}
func (s *Store) Reserve(ctx context.Context, u application.Upload, quota, staging int64) error {
	db := s.db
	var n int64
	if e := db.From(ctx, "media_uploads").Where("organization_id = ?", u.OrganizationID).Count(&n); e != nil {
		return e
	}
	if n >= 30 {
		return application.ErrQuota
	}
	r := db.From(ctx, "media_pools").Where("organization_id = ? AND used_bytes + reserved_bytes + ? <= ? AND used_bytes + staging_bytes + ? <= ?", u.OrganizationID, u.Delta, quota, u.StagingSize, staging).Set(map[string]any{"reserved_bytes": database.Expr("reserved_bytes + ?", u.Delta), "staging_bytes": database.Expr("staging_bytes + ?", u.StagingSize)})
	if r.Err != nil {
		return r.Err
	}
	if r.Affected != 1 {
		return application.ErrQuota
	}
	if e := db.From(ctx, "media_objects").Insert(&objectRow{ObjectKey: u.ObjectKey, OrganizationID: u.OrganizationID, StagingCharge: u.StagingSize}).Err; e != nil {
		return e
	}
	groups, e := json.Marshal(u.SourceGroups)
	if e != nil {
		return e
	}
	return db.From(ctx, "media_uploads").Insert(&uploadRow{SourceGroups: string(groups), ID: u.ID, ActorID: u.ActorID, OrganizationID: u.OrganizationID, AssetID: u.AssetID, Name: u.Name, ObjectKey: u.ObjectKey, State: u.State, Size: u.Size, Delta: u.Delta, StagingSize: u.StagingSize, ExpectedGeneration: u.ExpectedGeneration, ConfirmPublicReplacement: u.ConfirmPublicReplacement, TextEdit: u.TextEdit, ExpiresAt: u.ExpiresAt}).Err
}
func upload(r uploadRow) (application.Upload, error) {
	var groups []string
	if e := json.Unmarshal([]byte(r.SourceGroups), &groups); e != nil {
		return application.Upload{}, e
	}
	return application.Upload{SourceGroups: groups, ID: r.ID, ActorID: r.ActorID, OrganizationID: r.OrganizationID, AssetID: r.AssetID, Name: r.Name, ObjectKey: r.ObjectKey, State: r.State, Size: r.Size, Delta: r.Delta, StagingSize: r.StagingSize, ExpectedGeneration: r.ExpectedGeneration, ConfirmPublicReplacement: r.ConfirmPublicReplacement, TextEdit: r.TextEdit, ExpiresAt: r.ExpiresAt, ObjectInfo: application.ObjectInfo{Size: r.Size, Digest: r.Digest, MIME: r.MIME, Kind: r.Kind}}, nil
}
func (s *Store) Upload(ctx context.Context, org, actor, id string) (application.Upload, error) {
	var r uploadRow
	e := s.db.From(ctx, "media_uploads").Lock(es.LockUpdate).Where("id = ? AND organization_id = ? AND actor_id = ?", id, org, actor).One(&r)
	if e != nil {
		return application.Upload{}, wrap(e)
	}
	return upload(r)
}
func (s *Store) Claim(ctx context.Context, org, actor, id string, now time.Time) (application.Upload, error) {
	u, e := s.Upload(ctx, org, actor, id)
	if e != nil {
		return u, e
	}
	if u.State != "pending" || !now.Before(u.ExpiresAt) {
		return u, application.ErrConflict
	}
	e = changed(s.db.From(ctx, "media_uploads").Where("id = ? AND state = ?", id, "pending").Set(map[string]any{"state": "writing"}))
	u.State = "writing"
	return u, e
}
func (s *Store) Stage(ctx context.Context, u application.Upload, info application.ObjectInfo) error {
	if info.Size != u.Size {
		return domain.ErrInvalid
	}
	return changed(s.db.From(ctx, "media_uploads").Where("id = ? AND state = ? AND digest = ?", u.ID, "writing", "").Set(map[string]any{"digest": info.Digest, "mime": info.MIME, "kind": info.Kind}))
}
func (s *Store) Finish(ctx context.Context, u application.Upload, a domain.Asset, oldSize int64) error {
	db := s.db
	state := a.Snapshot()
	if u.ExpectedGeneration == 0 {
		if e := s.Insert(ctx, a); e != nil {
			return e
		}
	} else {
		old, e := s.Load(ctx, u.OrganizationID, u.AssetID)
		if e != nil {
			return e
		}
		if e = s.Save(ctx, a, u.ExpectedGeneration); e != nil {
			return e
		}
		if e = db.From(ctx, "media_objects").Where("object_key = ?", old.Snapshot().ObjectKey).Set(map[string]any{"retired_at": time.Now().UTC(), "staging_charge": oldSize}).Err; e != nil {
			return e
		}
	}
	if e := changed(db.From(ctx, "media_uploads").Where("id = ? AND state = ?", u.ID, "writing").Remove()); e != nil {
		return e
	}
	if e := db.From(ctx, "media_objects").Where("object_key = ?", u.ObjectKey).Set(map[string]any{"staging_charge": 0}).Err; e != nil {
		return e
	}
	return db.From(ctx, "media_pools").Where("organization_id = ?", u.OrganizationID).Set(map[string]any{"used_bytes": database.Expr("used_bytes + ?", state.Size-oldSize), "reserved_bytes": database.Expr("reserved_bytes - ?", u.Delta), "staging_bytes": database.Expr("staging_bytes - ?", u.StagingSize-oldSize)}).Err
}
func (s *Store) Abandon(ctx context.Context, u application.Upload, now time.Time) error {
	db := s.db
	r := db.From(ctx, "media_uploads").Where("id = ? AND organization_id = ?", u.ID, u.OrganizationID).Remove()
	if r.Err != nil {
		return r.Err
	}
	if r.Affected == 0 {
		return nil
	}
	if e := db.From(ctx, "media_pools").Where("organization_id = ?", u.OrganizationID).Set(map[string]any{"reserved_bytes": database.Expr("reserved_bytes - ?", u.Delta)}).Err; e != nil {
		return e
	}
	return db.From(ctx, "media_objects").Where("object_key = ?", u.ObjectKey).Set(map[string]any{"retired_at": now}).Err
}
func (s *Store) ArticleCounts(ctx context.Context, q application.Query, ids []string) (map[string]int64, error) {
	var rows []struct {
		ConsumerID string
		Total      int64
	}
	err := s.db.From(ctx, "media_references").Columns("consumer_id, COUNT(DISTINCT asset_id) AS total").
		Where("organization_id=? AND kind='article' AND consumer_id IN ?", q.OrganizationID, ids).
		Where("asset_id IN (?)", s.readable(ctx, q).Columns("id")).Group("consumer_id").All(&rows)
	if err != nil {
		return nil, err
	}
	counts := make(map[string]int64, len(rows))
	for _, r := range rows {
		counts[r.ConsumerID] = r.Total
	}
	return counts, nil
}

func (s *Store) ReferenceCount(ctx context.Context, id string, public bool) (int64, error) {
	q := s.db.From(ctx, "media_references").Where("asset_id = ?", id)
	if public {
		q = q.Where("public = ?", true)
	}
	var n int64
	e := q.Count(&n)
	return n, e
}
func (s *Store) References(ctx context.Context, id string) ([]application.ReferenceView, error) {
	var rows []referenceRow
	e := s.db.From(ctx, "media_references").Where("asset_id = ?", id).Order("kind, consumer_id, slot").Limit(100).All(&rows)
	out := make([]application.ReferenceView, 0, len(rows))
	for _, r := range rows {
		out = append(out, application.ReferenceView{Kind: r.Kind, ConsumerID: r.ConsumerID, Slot: r.Slot, Public: r.Public})
	}
	return out, e
}
func (s *Store) ReplaceReferences(ctx context.Context, org, kind, id, slot string, ids []string, public bool) error {
	db := s.db
	if e := db.From(ctx, "media_references").Where("organization_id = ? AND kind = ? AND consumer_id = ? AND slot = ?", org, kind, id, slot).Remove().Err; e != nil {
		return e
	}
	for _, asset := range ids {
		if e := db.From(ctx, "media_references").Insert(&referenceRow{OrganizationID: org, Kind: kind, ConsumerID: id, Slot: slot, AssetID: asset, Public: public}, es.DoNothing()).Err; e != nil {
			return e
		}
	}
	return nil
}
func (s *Store) RemoveReferences(ctx context.Context, org, kind, id string) error {
	return s.db.From(ctx, "media_references").Where("organization_id = ? AND kind = ? AND consumer_id = ?", org, kind, id).Remove().Err
}
func (s *Store) Expired(ctx context.Context, now time.Time, limit int) ([]application.Upload, error) {
	var rows []uploadRow
	e := s.db.From(ctx, "media_uploads").Where("expires_at <= ?", now).Order("organization_id, id").Limit(limit).All(&rows)
	out := make([]application.Upload, 0, len(rows))
	for _, r := range rows {
		u, err := upload(r)
		if err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, e
}
func (s *Store) Garbage(ctx context.Context, before time.Time, limit int) ([]string, error) {
	var rows []objectRow
	e := s.db.From(ctx, "media_objects").Where("retired_at IS NOT NULL AND retired_at < ?", before).Order("object_key").Limit(limit).All(&rows)
	out := make([]string, 0, len(rows))
	for _, r := range rows {
		out = append(out, r.ObjectKey)
	}
	return out, e
}
func (s *Store) RemoveGarbage(ctx context.Context, key string) error {
	db := s.db
	var row objectRow
	if e := db.From(ctx, "media_objects").Where("object_key = ? AND retired_at IS NOT NULL", key).One(&row); e != nil {
		if errors.Is(e, database.ErrMissing) {
			return nil
		}
		return e
	}
	if e := s.LockPool(ctx, row.OrganizationID); e != nil {
		return e
	}
	result := db.From(ctx, "media_objects").Where("object_key = ? AND retired_at IS NOT NULL", key).Remove()
	if result.Err != nil {
		return result.Err
	}
	if result.Affected == 0 {
		return nil
	}
	return db.From(ctx, "media_pools").Where("organization_id = ?", row.OrganizationID).Set(map[string]any{"staging_bytes": database.Expr("staging_bytes - ?", row.StagingCharge)}).Err
}
func (s *Store) Count(ctx context.Context, q application.Query) (int64, error) {
	var n int64
	err := s.readable(ctx, q).Count(&n)
	return n, err
}
