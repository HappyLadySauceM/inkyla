package database

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
	"modernc.org/sqlite"
)

var ErrDuplicate = errors.New("duplicate key")
var ErrMissing = sql.ErrNoRows

// Observer receives operation names only. Never expose statement text or arguments.
// Observer 仅接收操作名称，不暴露 SQL 文本或参数。
type Observer func(context.Context, string) (context.Context, func(error))

// DB binds an Ent SQL dialect to one shared pool or an explicit transaction.
// DB 将 Ent SQL 方言绑定到共享连接池或显式事务。
type DB struct {
	pool      *sql.DB
	tx        *sql.Tx
	name      string
	driver    *entsql.DialectBuilder
	observeFn Observer
}

func New(pool *sql.DB, name string) *DB {
	d := name
	if name == "sqlite" {
		d = dialect.SQLite
	}
	return &DB{pool: pool, name: name, driver: entsql.Dialect(d)}
}

func (d *DB) Name() string { return d.name }

func (d *DB) Pool() *sql.DB { return d.pool }

func (d *DB) Begin(ctx context.Context) (*DB, error) {
	if d.tx != nil {
		return nil, errors.New("nested database transaction")
	}
	tx, err := d.pool.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	bound := *d
	bound.tx = tx
	return &bound, nil
}

func (d *DB) Rollback() error { return d.tx.Rollback() }

func (d *DB) Atomic(ctx context.Context, fn func(*DB) error) error {
	tx, err := d.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(tx); err != nil {
		return err
	}
	return classify(tx.tx.Commit())
}

func classify(err error) error {
	if err == nil {
		return nil
	}
	var pg *pgconn.PgError
	var sq *sqlite.Error
	if errors.As(err, &pg) && pg.Code == "23505" || errors.As(err, &sq) && (sq.Code() == 1555 || sq.Code() == 2067) {
		return errors.Join(ErrDuplicate, err)
	}
	return err
}

type Change struct {
	Affected int64
	Err      error
}

type executor interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func (d *DB) connection() executor {
	if d.tx != nil {
		return d.tx
	}
	return d.pool
}

func (d *DB) observe(ctx context.Context, statement string) (context.Context, func(error)) {
	if d.observeFn == nil {
		return ctx, func(error) {}
	}
	op, _, _ := strings.Cut(strings.TrimSpace(statement), " ")
	switch strings.ToUpper(op) {
	case "SELECT", "INSERT", "UPDATE", "DELETE":
		return d.observeFn(ctx, strings.ToUpper(op))
	default:
		return d.observeFn(ctx, "EXECUTE")
	}
}

func statement(q entsql.Querier) (string, []any, error) {
	stmt, args := q.Query()
	if checked, ok := q.(interface{ Err() error }); ok {
		return stmt, args, checked.Err()
	}
	return stmt, args, nil
}

func (d *DB) write(ctx context.Context, q entsql.Querier) Change {
	stmt, args, err := statement(q)
	if err != nil {
		return Change{Err: err}
	}
	ctx, end := d.observe(ctx, stmt)
	result, err := d.connection().ExecContext(ctx, stmt, args...)
	end(err)
	if err != nil {
		return Change{Err: classify(err)}
	}
	count, err := result.RowsAffected()
	return Change{count, err}
}

func (d *DB) Exec(ctx context.Context, stmt string, args ...any) error {
	return d.write(ctx, d.raw(stmt, args...)).Err
}

func (d *DB) raw(stmt string, args ...any) entsql.Querier {
	var b entsql.Builder
	if d.name == "postgres" {
		b.SetDialect(dialect.Postgres)
	} else {
		b.SetDialect(dialect.SQLite)
	}
	bind(&b, stmt, args)
	return &b
}

// bind parameterizes trusted SQL fragments, including IN lists and correlated subqueries.
// bind 为静态 SQL 片段、IN 列表和关联子查询绑定参数。
func bind(b *entsql.Builder, text string, args []any) {
	for _, v := range args {
		prefix, rest, ok := strings.Cut(text, "?")
		if !ok {
			b.AddError(errors.New("missing query placeholder"))
			return
		}
		b.WriteString(prefix)
		text = rest
		switch value := v.(type) {
		case *Query:
			b.Join(value.selector())
		case []string:
			bindList(b, value)
		case []int64:
			bindList(b, value)
		default:
			b.Arg(value)
		}
	}
	if strings.Contains(text, "?") {
		b.AddError(errors.New("missing query argument"))
		return
	}
	b.WriteString(text)
}

func bindList[T string | int64](b *entsql.Builder, values []T) {
	b.Wrap(func(b *entsql.Builder) {
		if len(values) == 0 {
			b.WriteString("NULL")
		}
		for i, v := range values {
			if i != 0 {
				b.Comma()
			}
			b.Arg(v)
		}
	})
}

func Expr(text string, args ...any) entsql.Querier {
	return entsql.ExprFunc(func(b *entsql.Builder) { bind(b, text, args) })
}

func (d *DB) Read(ctx context.Context, text string, args ...any) *Query {
	return &Query{db: d, ctx: ctx, raw: d.raw(text, args...)}
}

func (d *DB) SetObserver(observer func(context.Context, string) (context.Context, func(error))) {
	d.observeFn = observer
}
