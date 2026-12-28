package database

import (
	"context"
	"errors"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/HappyLadySauceM/inkyla/pkg/config"
)

func TestQueryBindsValuesAndRollsBack(t *testing.T) {
	ctx := t.Context()
	db, pool, err := Open(ctx, config.DatabaseConfig{Driver: "sqlite", Path: filepath.Join(t.TempDir(), "records.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err := db.Exec(ctx, "CREATE TABLE records (id INTEGER PRIMARY KEY, label TEXT, values_json TEXT)"); err != nil {
		t.Fatal(err)
	}
	type record struct {
		ID     int64
		Label  string
		Values []string `db:"values_json,json"`
	}
	db.SetObserver(func(ctx context.Context, op string) (context.Context, func(error)) {
		switch op {
		case "SELECT", "INSERT", "UPDATE", "DELETE":
		default:
			t.Fatalf("unexpected operation %q", op)
		}
		return ctx, func(error) {}
	})
	want := record{1, "a ? '", []string{"one", "two"}}
	query := func() *Query { return db.From(ctx, "records") }
	if result := query().Insert(want); result.Err != nil || result.Affected != 1 {
		t.Fatalf("insert: %+v", result)
	}
	err = db.Atomic(ctx, func(tx *DB) error {
		if err := tx.From(ctx, "records").Where("id = ?", want.ID).Set(map[string]any{"label": "changed"}).Err; err != nil {
			return err
		}
		return tx.From(ctx, "records").Insert(want).Err
	})
	if !errors.Is(err, ErrDuplicate) {
		t.Fatalf("duplicate: %v", err)
	}
	for _, result := range []Change{
		query().Remove(),
		query().Set(map[string]any{"label": "no predicate"}),
		query().Where("1=1", 3).Remove(),
		query().Where("id = ?").Remove(),
	} {
		if result.Err == nil {
			t.Fatal("invalid mutation succeeded")
		}
	}
	if err := db.Exec(ctx, "DELETE FROM records", 1); err == nil {
		t.Fatal("accepted excess argument")
	}
	var got record
	if err := query().Where("id IN ? AND label IN ?", []int64{1, 2}, []string{want.Label}).One(&got); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("transaction failed to roll back: %+v, %v", got, err)
	}
	if err := query().Where("id IN ?", []int64{}).One(&got); !errors.Is(err, ErrMissing) {
		t.Fatalf("empty list: %v", err)
	}
	if err := query().Where("id=?", 1).Set(map[string]any{"label": nil, "values_json": nil}).Err; err != nil {
		t.Fatal(err)
	}
	if err := query().One(&got); err != nil || !reflect.DeepEqual(got, record{ID: 1}) {
		t.Fatalf("null fields: %+v, %v", got, err)
	}
}
