package assembly_test

import (
	"encoding/base64"
	"errors"
	"testing"
	"time"

	ai "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	infra "github.com/HappyLadySauceM/inkyla/internal/agent/infrastructure"
	id "github.com/HappyLadySauceM/inkyla/internal/identity/application"
	idinfra "github.com/HappyLadySauceM/inkyla/internal/identity/infrastructure"
)

func agentStore(t *testing.T, f *fixture) infra.Store {
	t.Helper()
	pool := f.db.Pool()
	return infra.NewStore(pool, f.db.Name())
}

func TestAgentAccessAndLimits(t *testing.T) {
	for _, db := range []string{"sqlite", "postgres"} {
		t.Run(db, func(t *testing.T) {
			f := organizationFixture(t, db)
			_, actor := organizationOwner(t, f)
			ctx := f.ctx
			access := id.MCPAccess{Auth: f.identity, Store: idinfra.MCPStore{DB: f.db}}
			g := id.Grant{Name: "local", Scopes: []string{"read"}, Expires: time.Now().Unix() + 3600}
			token, e := access.Issue(ctx, actor, "", g)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = access.Verify(ctx, token); e == nil {
				t.Fatal("disabled service accepted token")
			}
			_, version, err := access.Store.State(ctx)
			if err != nil || version < 1 {
				t.Fatal(version, err)
			}
			if e = access.Store.Switch(ctx, true, version); e != nil {
				t.Fatal(e)
			}
			if err := access.Store.Switch(ctx, false, version); !errors.Is(err, id.ErrConflict) {
				t.Fatal("stale switch", err)
			}
			grant, e := access.Verify(ctx, token)
			if e != nil || grant.Allows("delete") {
				t.Fatal(e)
			}
			if _, err := f.identity.SetUsername(ctx, id.SetUsernameCommand{UserID: actor, Username: "renamed-owner", ExpectedVersion: grant.SecurityVersion}); err != nil {
				t.Fatal(err)
			}
			if _, err := access.Verify(ctx, token); err != nil {
				t.Fatal("username change invalidated token", err)
			}
			g.Version = grant.Version
			g.Expires = id.MCPNoExpiry
			g.Scopes = []string{"read", "media"}
			if _, e = access.Issue(ctx, actor, grant.ID, g); e != nil {
				t.Fatal(e)
			}
			stale := g
			stale.Scopes = []string{"read", "publish"}
			if _, err := access.Issue(ctx, actor, grant.ID, stale); !errors.Is(err, id.ErrConflict) {
				t.Fatal("stale permissions", err)
			}
			grant, e = access.Verify(ctx, token)
			if e != nil || !grant.Allows("media") || grant.Expires != id.MCPNoExpiry {
				t.Fatal("scope update", e)
			}
			if _, err := f.identity.ChangePassword(ctx, id.ChangePasswordCommand{UserID: actor, CurrentPassword: "original passphrase", NewPassword: "new secure passphrase"}); err != nil {
				t.Fatal(err)
			}
			if _, err := access.Verify(ctx, token); err != nil {
				t.Fatal("password change invalidated permanent token", err)
			}
			g.Rotate = true
			if _, err := access.Issue(ctx, actor, grant.ID, g); !errors.Is(err, id.ErrConflict) {
				t.Fatal("stale rotation", err)
			}
			g.Version = grant.Version
			next, e := access.Issue(ctx, actor, grant.ID, g)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = access.Verify(ctx, token); e == nil {
				t.Fatal("rotated token still accepted")
			}
			if rotated, err := access.Verify(ctx, next); err != nil || rotated.Expires != id.MCPNoExpiry {
				t.Fatal("rotation lost permanent grant", err)
			}
			if err := access.Store.Revoke(ctx, actor, grant.ID, grant.Version); !errors.Is(err, id.ErrConflict) {
				t.Fatal("stale revocation", err)
			}
			if e = access.Store.Revoke(ctx, actor, grant.ID, grant.Version+1); e != nil {
				t.Fatal(e)
			}
			if _, e = access.Verify(ctx, next); e == nil {
				t.Fatal("revoked token still accepted")
			}
			store := agentStore(t, f)
			s := ai.New(store, infra.NewProvider(base64.StdEncoding.EncodeToString(make([]byte, 32))))
			view, e := s.Config(ctx)
			if e != nil || view.Chat || view.HasKey {
				t.Fatal(e)
			}
			in := ai.Input{Settings: view.Settings, Key: "fixture-key"}
			if e = s.Save(ctx, in); e != nil {
				t.Fatal(e)
			}
			if e = s.Save(ctx, in); !errors.Is(e, ai.Conflict) {
				t.Fatal(e)
			}
			c, k, e := store.Load(ctx)
			if e != nil || k == "" || k == in.Key {
				t.Fatal("secret storage")
			}
			c.URL = "https://example.com/v1"
			if s.Save(ctx, ai.Input{Settings: c}) == nil {
				t.Fatal("key forwarded across endpoints")
			}
		})
	}
}

func TestCallMetricsStorage(t *testing.T) {
	for _, db := range []string{"sqlite", "postgres"} {
		t.Run(db, func(t *testing.T) {
			f := organizationFixture(t, db)
			models := agentStore(t, f)
			tools := idinfra.MCPStore{DB: f.db}
			now := time.Now().UTC()
			start := now.Unix()
			duration := int64(0)
			input, output := 11, 4
			if err := models.Reserve(f.ctx, "summary", "", ai.Settings{}, now); err != nil {
				t.Fatal(err)
			}
			if err := models.Finish(f.ctx, ai.Call{ID: "model", Created: start, Kind: "summary", Tokens: 15, InputTokens: &input, OutputTokens: &output, Success: true}); err != nil {
				t.Fatal(err)
			}
			if err := tools.Log(f.ctx, id.MCPLog{ID: "tool", TokenID: "key", Created: start, Success: true, DurationMS: &duration, Impact: "edit", Added: &input, Removed: &output}, nil); err != nil {
				t.Fatal(err)
			}
			if err := tools.Log(f.ctx, id.MCPLog{ID: "earlier", Created: start - 1}, nil); err != nil {
				t.Fatal(err)
			}
			var calls []ai.Call
			if err := models.VisitCalls(f.ctx, start, start+1, func(c ai.Call) { calls = append(calls, c) }); err != nil {
				t.Fatal(err)
			}
			if len(calls) != 1 || calls[0].InputTokens == nil || calls[0].OutputTokens == nil || *calls[0].InputTokens != input || *calls[0].OutputTokens != output {
				t.Fatalf("token usage lost: %+v", calls)
			}
			var logs []id.MCPLog
			if err := tools.VisitLogs(f.ctx, start, start+1, func(l id.MCPLog) { logs = append(logs, l) }); err != nil {
				t.Fatal(err)
			}
			if len(logs) != 1 || logs[0].DurationMS == nil || *logs[0].DurationMS != 0 || logs[0].Added == nil || logs[0].Removed == nil || *logs[0].Added != input || *logs[0].Removed != output || logs[0].Impact != "edit" {
				t.Fatalf("audit measures lost: %+v", logs)
			}
		})
	}
}

func TestConcurrentMCPGrantEdits(t *testing.T) {
	for _, db := range []string{"sqlite", "postgres"} {
		t.Run(db, func(t *testing.T) {
			f := organizationFixture(t, db)
			_, actor := organizationOwner(t, f)
			ctx := f.ctx
			access := id.MCPAccess{Auth: f.identity, Store: idinfra.MCPStore{DB: f.db}}
			if err := access.Store.Switch(ctx, true, 1); err != nil {
				t.Fatal(err)
			}
			token, err := access.Issue(ctx, actor, "", id.Grant{Name: "original", Scopes: []string{"read"}, Expires: id.MCPNoExpiry})
			if err != nil {
				t.Fatal(err)
			}
			grant, err := access.Verify(ctx, token)
			if err != nil {
				t.Fatal(err)
			}
			if err := access.Store.Log(ctx, id.MCPLog{ID: "read", TokenID: grant.ID, Created: time.Now().Unix(), Success: true}, nil); err != nil {
				t.Fatal(err)
			}
			start := make(chan struct{})
			results := make(chan error, 2)
			for _, name := range []string{"first", "second"} {
				go func() {
					<-start
					_, e := access.Issue(ctx, actor, grant.ID, id.Grant{Version: grant.Version, Name: name, Scopes: []string{"read"}, Expires: id.MCPNoExpiry})
					results <- e
				}()
			}
			close(start)
			var saved, conflict int
			for range 2 {
				e := <-results
				switch {
				case e == nil:
					saved++
				case errors.Is(e, id.ErrConflict):
					conflict++
				default:
					t.Fatal(e)
				}
			}
			current, err := access.Verify(ctx, token)
			if err != nil || saved != 1 || conflict != 1 || current.Version != grant.Version+1 || current.Name == grant.Name || current.LastUsed == 0 {
				t.Fatal("grant update or usage lost", saved, conflict, err)
			}
		})
	}
}
