package infrastructure

import (
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/HappyLadySauceM/inkyla/sql/sqlite"
)

func agentStore(t *testing.T) (Store, *sql.DB) {
	t.Helper()
	_, pool, err := database.Open(t.Context(), config.DatabaseConfig{Driver: "sqlite", Path: filepath.Join(t.TempDir(), "agent.db")})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pool.Close() })
	if err := sqlite.Apply(t.Context(), pool); err != nil {
		t.Fatal(err)
	}
	return NewStore(pool, "sqlite"), pool
}

func TestCallTransactionAndPagination(t *testing.T) {
	store, _ := agentStore(t)
	ctx := t.Context()
	now := time.Now().UTC().Truncate(time.Second)
	call := app.Call{ID: "b", Created: now.Unix(), Kind: "summary", Tokens: 5, Failure: "provider", DurationMS: 125}
	if err := store.Reserve(ctx, call.Kind, "", app.Settings{}, now); err != nil {
		t.Fatal(err)
	}
	if err := store.Finish(ctx, call); err != nil {
		t.Fatal(err)
	}
	if err := store.Finish(ctx, call); err == nil {
		t.Fatal("duplicate call accepted")
	}
	zero := 0
	next := app.Call{ID: "a", Created: now.Unix(), Kind: "summary", Success: true, InputTokens: &zero}
	if err := store.Reserve(ctx, next.Kind, "", app.Settings{}, now); err != nil {
		t.Fatal(err)
	}
	if err := store.Finish(ctx, next); err != nil {
		t.Fatal(err)
	}
	usage, err := store.Usage(ctx)
	if err != nil || len(usage) != 1 || usage[0].Calls != 2 || usage[0].Tokens != 5 || usage[0].Failures != 1 {
		t.Fatalf("duplicate changed totals: %+v, %v", usage, err)
	}
	calls, err := store.Calls(ctx, now.Unix(), 0)
	if err != nil || len(calls) != 2 || calls[0].ID != "a" || calls[0].InputTokens == nil || *calls[0].InputTokens != 0 || calls[0].OutputTokens != nil {
		t.Fatalf("unexpected first call: %+v, %v", calls, err)
	}
	calls, err = store.Calls(ctx, now.Unix(), 1)
	if err != nil || len(calls) != 1 || calls[0] != call {
		t.Fatalf("unexpected offset: %+v, %v", calls, err)
	}
}
