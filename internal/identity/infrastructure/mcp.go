package infrastructure

import (
	"context"
	"encoding/json"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"time"

	app "github.com/HappyLadySauceM/inkyla/internal/identity/application"
)

type MCPStore struct{ DB *database.DB }

func (s MCPStore) State(ctx context.Context) (bool, int64, error) {
	var enabled bool
	var version int64
	err := s.DB.From(ctx, "identity_mcp_state").Where("id=1").Columns("enabled,version").Scan(&enabled, &version)
	return enabled, version, err
}
func checkGrantChange(r database.Change) error {
	if r.Err != nil {
		return r.Err
	}
	if r.Affected != 1 {
		return app.ErrConflict
	}
	return nil
}
func (s MCPStore) Switch(ctx context.Context, enabled bool, version int64) error {
	return checkGrantChange(s.DB.From(ctx, "identity_mcp_state").Where("id=1 AND version=?", version).Set(map[string]any{"enabled": enabled, "version": database.Expr("version+1")}))
}

func (s MCPStore) Tokens(ctx context.Context, a string) ([]app.MCPToken, error) {
	rows := []app.MCPToken{}
	e := s.DB.From(ctx, "identity_mcp_tokens").Where("actor=?", a).Order("name,id").All(&rows)
	return rows, e
}

func (s MCPStore) Find(ctx context.Context, d string) (app.MCPToken, error) {
	var t app.MCPToken
	e := s.DB.From(ctx, "identity_mcp_tokens").Where("digest=? AND EXISTS (SELECT 1 FROM identity_mcp_state WHERE enabled)", d).One(&t)
	return t, e
}

func (s MCPStore) Save(ctx context.Context, t app.MCPToken, mode string) error {
	q := s.DB.From(ctx, "identity_mcp_tokens")
	if mode == "create" {
		return s.DB.Exec(ctx, "INSERT INTO identity_mcp_tokens(id,actor,security_version,name,digest,scopes,expires) VALUES(?,?,?,?,?,?,?)", t.ID, t.Actor, t.SecurityVersion, t.Name, t.Digest, t.Scopes, t.Expires)
	}
	q = q.Where("id=? AND actor=? AND version=?", t.ID, t.Actor, t.Version)
	t.Version++
	fields := []string{"name", "scopes", "expires", "version"}
	if mode != "update" {
		fields = append(fields, "digest", "security_version")
	}
	return checkGrantChange(q.SetFields(t, fields...))
}

func (s MCPStore) Revoke(ctx context.Context, a, id string, version int64) error {
	return checkGrantChange(s.DB.From(ctx, "identity_mcp_tokens").Where("id=? AND actor=? AND version=?", id, a, version).Remove())
}

func (s MCPStore) Log(ctx context.Context, l app.MCPLog, changes []app.MCPChange) error {
	if changes == nil {
		changes = []app.MCPChange{}
	}
	raw, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	return s.DB.Atomic(ctx, func(tx *database.DB) error {
		if e := tx.From(ctx, "identity_mcp_tokens").Where("id=?", l.TokenID).Set(map[string]any{"last_used": l.Created}).Err; e != nil {
			return e
		}
		if e := tx.Exec(ctx, "DELETE FROM identity_mcp_logs WHERE created < ?", time.Unix(l.Created, 0).UTC().Truncate(24*time.Hour).AddDate(0, 0, -364).Unix()); e != nil {
			return e
		}
		return tx.Exec(ctx, "INSERT INTO identity_mcp_logs(id,token_id,name,operation,target,success,created,target_name,failure,changes,duration_ms,impact,added,removed) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)", l.ID, l.TokenID, l.Name, l.Operation, l.Target, l.Success, l.Created, l.TargetName, l.Failure, string(raw), l.DurationMS, l.Impact, l.Added, l.Removed)
	})
}

func (s MCPStore) history(ctx context.Context, since int64, token string) *database.Query {
	q := s.DB.From(ctx, "identity_mcp_logs").Where("created >= ?", since)
	if token != "" {
		q = q.Where("token_id = ?", token)
	}
	return q
}

func (s MCPStore) Logs(ctx context.Context, since int64, token string, offset, limit int) ([]app.MCPLog, error) {
	rows := []app.MCPLog{}
	e := s.history(ctx, since, token).Columns("id,token_id,name,operation,target,success,created,target_name,failure,duration_ms,impact,added,removed").Order("created DESC,id").Offset(offset).Limit(min(limit, 100)).All(&rows)
	return rows, e
}

func (s MCPStore) Usage(ctx context.Context, token string) ([]app.MCPUsage, error) {
	since := time.Now().UTC().Truncate(24*time.Hour).AddDate(0, 0, -364).Unix()
	var buckets []struct{ EpochDay, Calls, Failures int64 }
	err := s.history(ctx, since, token).Columns("created / 86400 AS epoch_day, COUNT(*) AS calls, SUM(CASE WHEN success THEN 0 ELSE 1 END) AS failures").Group("epoch_day").Order("epoch_day DESC").All(&buckets)
	rows := make([]app.MCPUsage, len(buckets))
	for i, b := range buckets {
		rows[i] = app.MCPUsage{Day: time.Unix(b.EpochDay*86400, 0).UTC().Format(time.DateOnly), Calls: b.Calls, Failures: b.Failures}
	}
	return rows, err
}

func (s MCPStore) Changes(ctx context.Context, id string) ([]app.MCPChange, error) {
	var raw string
	since := time.Now().UTC().Truncate(24*time.Hour).AddDate(0, 0, -364).Unix()
	if err := s.history(ctx, since, "").Columns("changes").Where("id=?", id).Scan(&raw); err != nil {
		return nil, err
	}
	if raw == "" {
		return nil, nil
	}
	var changes []app.MCPChange
	err := json.Unmarshal([]byte(raw), &changes)
	return changes, err
}

// VisitLogs streams metadata in timeline order without loading change snapshots.
// VisitLogs 按时间线顺序流式读取元数据，不加载变更快照。
func (s MCPStore) VisitLogs(ctx context.Context, start, end int64, visit func(app.MCPLog)) error {
	q := s.DB.From(ctx, "identity_mcp_logs").Columns("id,token_id,name,operation,target,success,created,target_name,failure,duration_ms,impact,added,removed").Where("created >= ? AND created < ?", start, end).Order("created DESC,id")
	rows, err := q.Rows()
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var v app.MCPLog
		if err := rows.Scan(&v.ID, &v.TokenID, &v.Name, &v.Operation, &v.Target, &v.Success, &v.Created, &v.TargetName, &v.Failure, &v.DurationMS, &v.Impact, &v.Added, &v.Removed); err != nil {
			return err
		}
		visit(v)
	}
	return rows.Err()
}
