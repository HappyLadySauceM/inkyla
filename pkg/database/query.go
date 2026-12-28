package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sort"
	"strings"

	es "entgo.io/ent/dialect/sql"
)

// Query keeps static SQL projections and predicates separate from data values.
// Query 将静态投影、查询条件与数据值分开。
type Query struct {
	db    *DB
	ctx   context.Context
	table string
	sel   *es.Selector
	raw   es.Querier
}

func (d *DB) From(ctx context.Context, table string) *Query {
	src := strings.Fields(table)
	t := d.driver.Table(src[0])
	if len(src) > 1 {
		t.As(src[len(src)-1])
	}
	return &Query{db: d, ctx: ctx, table: src[0], sel: d.driver.Select().From(t)}
}

func (q *Query) selector() es.Querier {
	if q.raw != nil {
		return q.raw
	}
	return q.sel
}

func (q *Query) Where(s string, v ...any) *Query {
	q.sel.Where(es.P(func(b *es.Builder) {
		b.WriteByte('(')
		bind(b, s, v)
		b.WriteByte(')')
	}))
	return q
}

func (q *Query) Columns(text string, args ...any) *Query {
	q.sel.SelectExpr(Expr(text, args...))
	return q
}

func (q *Query) Group(column string) *Query { q.sel.GroupBy(column); return q }

func (q *Query) Order(expr string) *Query { q.sel.OrderExpr(es.Raw(expr)); return q }

func (q *Query) Limit(n int) *Query {
	if n >= 0 {
		q.sel.Limit(n)
	}
	return q
}

func (q *Query) Offset(n int) *Query {
	if n > 0 {
		q.sel.Offset(n)
	}
	return q
}

func (q *Query) Lock(strength es.LockStrength, opts ...es.LockOption) *Query {
	if q.db.name == "postgres" {
		q.sel.For(strength, opts...)
	}
	return q
}

func (q *Query) Join(join string, args ...any) *Query {
	head, condition, ok := strings.Cut(join, " ON ")
	if !ok {
		panic("invalid static join")
	}
	parts := strings.Fields(head)
	i := 1
	if parts[0] == "LEFT" {
		i++
	}
	table := q.db.driver.Table(parts[i]).As(parts[i])
	if len(parts) > i+1 {
		table.As(parts[len(parts)-1])
	}
	if parts[0] == "LEFT" {
		q.sel.LeftJoin(table)
	} else {
		q.sel.Join(table)
	}
	q.sel.OnP(es.P(func(b *es.Builder) { bind(b, condition, args) }))
	return q
}

func (q *Query) Rows() (*sql.Rows, error) {
	text, args, err := statement(q.selector())
	if err != nil {
		return nil, err
	}
	ctx, end := q.db.observe(q.ctx, text)
	rows, err := q.db.connection().QueryContext(ctx, text, args...)
	end(err)
	return rows, err
}

func (q *Query) Scan(values ...any) error {
	rows, err := q.Rows()
	if err != nil {
		return err
	}
	defer rows.Close()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return err
		}
		return sql.ErrNoRows
	}
	return rows.Scan(values...)
}

func (q *Query) Count(n any) error {
	copy := *q
	copy.sel = q.sel.Clone().SelectExpr(es.Raw("COUNT(*)"))
	return copy.Scan(n)
}

func (q *Query) Remove() Change {
	if q.sel.P() == nil {
		return Change{Err: errors.New("delete requires a predicate")}
	}
	stmt := q.db.driver.Delete(q.table).Where(q.sel.P())
	return q.db.write(q.ctx, stmt)
}

func (q *Query) Set(changes map[string]any) Change {
	if len(changes) == 0 || q.sel.P() == nil {
		return Change{Err: errors.New("update requires values and a predicate")}
	}
	stmt := q.db.driver.Update(q.table).Where(q.sel.P())
	keys := make([]string, 0, len(changes))
	for k := range changes {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, name := range keys {
		if changes[name] == nil {
			stmt.SetNull(name)
		} else {
			stmt.Set(name, changes[name])
		}
	}
	return q.db.write(q.ctx, stmt)
}

func (q *Query) Insert(row any, conflict ...es.ConflictOption) Change {
	fields, err := Fields(row)
	if err != nil {
		return Change{Err: err}
	}
	cols := make([]string, 0, len(fields))
	for col := range fields {
		cols = append(cols, col)
	}
	sort.Strings(cols)
	vals := make([]any, len(cols))
	for i, col := range cols {
		vals[i] = fields[col]
	}
	stmt := q.db.driver.Insert(q.table).Columns(cols...).Values(vals...)
	if len(conflict) > 0 {
		stmt.OnConflict(conflict...)
	}
	return q.db.write(q.ctx, stmt)
}

func (q *Query) SetFields(row any, columns ...string) Change {
	fields, err := Fields(row)
	if err != nil {
		return Change{Err: err}
	}
	if len(columns) == 0 {
		return q.Set(fields)
	}
	values := make(map[string]any, len(columns))
	for _, name := range columns {
		v, ok := fields[name]
		if !ok {
			return Change{Err: fmt.Errorf("unknown update column %s", name)}
		}
		values[name] = v
	}
	return q.Set(values)
}

func ReplaceColumns(columns ...string) es.ConflictOption {
	return es.ResolveWith(func(u *es.UpdateSet) {
		for _, column := range columns {
			u.SetExcluded(column)
		}
	})
}
