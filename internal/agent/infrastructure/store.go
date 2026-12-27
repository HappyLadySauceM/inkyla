// Package infrastructure implements AI storage and provider adapters.
// Package infrastructure 实现 AI 存储与模型适配。
package infrastructure

import (
	"context"
	stdsql "database/sql"
	"encoding/json"
	"time"

	"entgo.io/ent/dialect"
	"entgo.io/ent/dialect/sql"
	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	"github.com/HappyLadySauceM/inkyla/internal/agent/infrastructure/ent"
	"github.com/HappyLadySauceM/inkyla/internal/agent/infrastructure/ent/aicall"
	"github.com/HappyLadySauceM/inkyla/internal/agent/infrastructure/ent/aisettings"
)

type Store struct {
	db      *ent.Client
	dialect *sql.DialectBuilder
}

// NewStore uses the application's pool without taking ownership of its lifetime.
// NewStore 使用应用共享的连接池，连接池生命周期由应用负责。
func NewStore(pool *stdsql.DB, driver string) Store {
	if driver == "sqlite" {
		driver = dialect.SQLite
	}
	db := ent.NewClient(ent.Driver(sql.OpenDB(driver, pool)))
	return Store{db: db, dialect: sql.Dialect(driver)}
}

func (s Store) Load(ctx context.Context) (app.Settings, string, error) {
	c := app.Settings{URL: "https://api.openai.com/v1", Minute: 5, Daily: 30, Total: 300, Output: 1024}
	row, err := s.db.AISettings.Get(ctx, 1)
	if ent.IsNotFound(err) {
		return c, "", stdsql.ErrNoRows
	}
	if err != nil {
		return c, "", err
	}
	err = json.Unmarshal([]byte(row.Settings), &c)
	c.Version = row.Version
	return c, row.Secret, err
}

func (s Store) Save(ctx context.Context, c app.Settings, k string) error {
	b, err := json.Marshal(c)
	if err != nil {
		return err
	}
	n, err := s.db.AISettings.Update().Where(aisettings.ID(1), aisettings.Version(c.Version)).
		SetSettings(string(b)).SetSecret(k).AddVersion(1).Save(ctx)
	if err != nil {
		return err
	}
	if n != 1 {
		return app.Conflict
	}
	return nil
}

// Keep composite-key updates on the same transaction as the generated entities.
// 复合主键表的更新和生成实体共用同一个事务。
type agentTx struct {
	*ent.Tx
	*sql.DialectBuilder
}

func (t agentTx) exec(ctx context.Context, q sql.Querier) (int64, error) {
	query, args := q.Query()
	result, err := t.ExecContext(ctx, query, args...)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

func (s Store) transaction(ctx context.Context, fn func(agentTx) error) error {
	tx, err := s.db.Tx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(agentTx{tx, s.dialect}); err != nil {
		return err
	}
	return tx.Commit()
}

const usageTable = "agent_ai_usage"

var reserveVisitor func(context.Context, agentTx, string, app.Settings, time.Time) error

func (s Store) Reserve(ctx context.Context, kind, visitor string, c app.Settings, now time.Time) error {
	return s.transaction(ctx, func(tx agentTx) error {
		cutoff := now.Truncate(24*time.Hour).AddDate(0, 0, -364)
		if _, err := tx.exec(ctx, tx.Delete(usageTable).Where(sql.LT("day", cutoff.Format(time.DateOnly)))); err != nil {
			return err
		}
		if _, err := tx.AICall.Delete().Where(aicall.CreatedLT(cutoff.Unix())).Exec(ctx); err != nil {
			return err
		}
		if kind == "chat" {
			if reserveVisitor == nil {
				return app.Unavailable
			}
			if err := reserveVisitor(ctx, tx, visitor, c, now); err != nil {
				return err
			}
		}
		_, err := tx.exec(ctx, tx.Insert(usageTable).Columns("day", "kind", "calls").
			Values(now.Format(time.DateOnly), kind, 1).
			OnConflict(sql.ConflictColumns("day", "kind"), sql.ResolveWith(func(u *sql.UpdateSet) {
				u.Add("calls", 1)
			})))
		return err
	})
}

func (s Store) Finish(ctx context.Context, call app.Call) error {
	return s.transaction(ctx, func(tx agentTx) error {
		day := time.Unix(call.Created, 0).UTC().Format(time.DateOnly)
		update := tx.Update(usageTable).Add("tokens", call.Tokens).
			Where(sql.And(sql.EQ("day", day), sql.EQ("kind", call.Kind)))
		if !call.Success {
			update.Add("failures", 1)
		}
		if _, err := tx.exec(ctx, update); err != nil {
			return err
		}
		return tx.AICall.Create().SetID(call.ID).SetCreated(call.Created).SetKind(call.Kind).
			SetModel(call.Model).SetTokens(call.Tokens).SetSuccess(call.Success).SetDurationMs(call.DurationMS).
			SetNillableInputTokens(call.InputTokens).SetNillableOutputTokens(call.OutputTokens).
			SetFailure(call.Failure).Exec(ctx)
	})
}

func (s Store) Calls(ctx context.Context, since int64, offset int) ([]app.Call, error) {
	items, err := s.db.AICall.Query().Where(aicall.CreatedGTE(since)).
		Order(ent.Desc(aicall.FieldCreated), ent.Asc(aicall.FieldID)).Offset(offset).Limit(21).All(ctx)
	if err != nil {
		return nil, err
	}
	rows := make([]app.Call, 0, len(items))
	for _, v := range items {
		rows = append(rows, app.Call{ID: v.ID, Created: v.Created, Kind: v.Kind, Model: v.Model, Tokens: v.Tokens,
			Success: v.Success, DurationMS: v.DurationMs, InputTokens: v.InputTokens, OutputTokens: v.OutputTokens, Failure: v.Failure})
	}
	return rows, nil
}

func (s Store) Usage(ctx context.Context) ([]app.Usage, error) {
	since := time.Now().UTC().AddDate(0, 0, -364).Format(time.DateOnly)
	d := s.dialect
	query, args := d.Select("day", "kind", "calls", "failures", "tokens").From(d.Table(usageTable)).
		Where(sql.GTE("day", since)).OrderBy(sql.Desc("day"), "kind").Query()
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []app.Usage{}
	for rows.Next() {
		var u app.Usage
		if err := rows.Scan(&u.Day, &u.Kind, &u.Calls, &u.Failures, &u.Tokens); err != nil {
			return nil, err
		}
		result = append(result, u)
	}
	return result, rows.Err()
}

// VisitCalls streams metadata in timeline order without loading change snapshots.
// VisitCalls 按时间线顺序流式读取元数据，不加载变更快照。
func (s Store) VisitCalls(ctx context.Context, start, end int64, visit func(app.Call)) error {
	d := s.dialect
	query, args := d.Select(aicall.Columns...).From(d.Table(aicall.Table)).
		Where(sql.And(sql.GTE(aicall.FieldCreated, start), sql.LT(aicall.FieldCreated, end))).
		OrderBy(sql.Desc(aicall.FieldCreated), aicall.FieldID).Query()
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var v app.Call
		if err := rows.Scan(&v.ID, &v.Created, &v.Kind, &v.Model, &v.Tokens, &v.Success, &v.DurationMS, &v.InputTokens, &v.OutputTokens, &v.Failure); err != nil {
			return err
		}
		visit(v)
	}
	return rows.Err()
}
