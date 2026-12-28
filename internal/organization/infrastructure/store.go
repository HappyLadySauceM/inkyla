package infrastructure

import (
	"context"
	es "entgo.io/ent/dialect/sql"
	"errors"
	"github.com/HappyLadySauceM/inkyla/pkg/database"

	"github.com/HappyLadySauceM/inkyla/internal/organization/application"
	"github.com/HappyLadySauceM/inkyla/internal/organization/domain"

	"time"
)

type Store struct{ db *database.DB }

// NewStore binds repositories to a root connection or an explicit transaction.
// NewStore 将仓储绑定到根连接或显式事务。
func NewStore(db *database.DB) *Store { return &Store{db: db} }

type orgRow struct {
	ID                string
	Name              string
	OwnerMembershipID *string
	Version           int64
	CreatedAt         time.Time
	UpdatedAt         time.Time
}

type memberRow struct {
	ID             string
	OrganizationID string
	UserID         string
	Role           string
	Status         string
	Version        int64
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

func (s *Store) LoadOrganization(ctx context.Context, id string) (domain.Organization, error) {
	var r orgRow
	if err := s.db.From(ctx, "organizations").Lock(es.LockShare).Where("id=?", id).One(&r); err != nil {
		return domain.Organization{}, notFound(err)
	}
	if r.OwnerMembershipID == nil {
		return domain.Organization{}, domain.ErrConflict
	}
	return domain.RestoreOrganization(domain.OrganizationState{ID: domain.OrganizationID(r.ID), Name: r.Name, OwnerMembershipID: domain.MembershipID(*r.OwnerMembershipID), Version: r.Version})
}
func (s *Store) InsertOrganization(ctx context.Context, o domain.Organization) error {
	v := o.Snapshot()
	owner := string(v.OwnerMembershipID)
	now := time.Now().UTC()
	if err := s.db.From(ctx, "organizations").Insert(&orgRow{ID: string(v.ID), Name: v.Name, OwnerMembershipID: &owner, Version: v.Version, CreatedAt: now, UpdatedAt: now}).Err; err != nil {
		return conflict(err)
	}
	return s.db.Exec(ctx, "INSERT INTO organization_topologies (organization_id) VALUES (?)", v.ID)
}
func (s *Store) MemberByUser(ctx context.Context, org, user string) (domain.Membership, error) {
	var r memberRow
	if err := s.db.From(ctx, "memberships").Lock(es.LockShare).Where("organization_id=? AND user_id=?", org, user).One(&r); err != nil {
		return domain.Membership{}, notFound(err)
	}
	v := domain.MembershipState{ID: domain.MembershipID(r.ID), OrganizationID: domain.OrganizationID(r.OrganizationID), UserID: r.UserID, Role: domain.Role(r.Role), Status: domain.MembershipStatus(r.Status), Version: r.Version}
	return domain.RestoreMembership(v)
}
func (s *Store) InsertMembership(ctx context.Context, m domain.Membership) error {
	v := m.Snapshot()
	now := time.Now().UTC()
	return conflict(s.db.From(ctx, "memberships").Insert(&memberRow{ID: string(v.ID), OrganizationID: string(v.OrganizationID), UserID: v.UserID, Role: string(v.Role), Status: string(v.Status), Version: v.Version, CreatedAt: now, UpdatedAt: now}).Err)
}

// ActiveMemberships only needs a second row to detect ambiguous site access.
// ActiveMemberships 读取至多两行即可识别站点归属不唯一的情况。
func (s *Store) ActiveMemberships(ctx context.Context, user string) ([]application.SiteMembership, error) {
	var out []application.SiteMembership
	err := s.db.From(ctx, "organizations o").Columns("o.id AS site_id, m.id = o.owner_membership_id AS is_owner").Join("JOIN memberships m ON m.organization_id = o.id").Where("m.user_id = ? AND m.status = 'active'", user).Limit(2).All(&out)
	return out, err
}

func notFound(err error) error {
	if errors.Is(err, database.ErrMissing) {
		return domain.ErrNotFound
	}
	return err
}
func conflict(err error) error {
	if errors.Is(err, database.ErrDuplicate) {
		return domain.ErrConflict
	}
	return err
}
func (s *Store) RequireEmptyDeployment(ctx context.Context) error {
	if s.db.Name() == "postgres" {
		if err := s.db.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('system:organization',0))"); err != nil {
			return err
		}
	}
	var count int64
	if err := s.db.From(ctx, "organizations").Count(&count); err != nil {
		return err
	}
	if count != 0 {
		return domain.ErrConflict
	}
	return nil
}

func (s *Store) OwnerID(ctx context.Context) (string, error) {
	var id string
	err := s.db.From(ctx, "organizations o").Columns("m.user_id").Join("JOIN memberships m ON m.organization_id=o.id AND m.id=o.owner_membership_id").Where("m.status='active'").Scan(&id)
	return id, err
}

// OrganizationCount reads deployment cardinality for startup validation without mutating organizations.
// OrganizationCount 读取部署的组织数量用于启动校验，不修改组织数据。
func (s *Store) OrganizationCount(ctx context.Context) (int64, error) {
	var count int64
	err := s.db.From(ctx, "organizations").Count(&count)
	return count, err
}
