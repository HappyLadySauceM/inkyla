package assembly_test

import (
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"reflect"
	"sort"
	"testing"
	"time"

	"github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
)

// TestFinalSchemaColumns compares real migrated schemas, excluding dialect-specific migration bookkeeping and types.
// TestFinalSchemaColumns 比较真实迁移后的表及列，不比较方言专属迁移记录和类型名称。
func TestFinalSchemaColumns(t *testing.T) {
	sqlite := organizationFixture(t, "sqlite")
	postgres := organizationFixture(t, "postgres")
	var tables []string
	if err := sqlite.db.Read(t.Context(), "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'schema_migrations' ORDER BY name").All(&tables); err != nil {
		t.Fatal(err)
	}
	var pgTables []string
	if err := postgres.db.Read(t.Context(), "SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' AND table_name<>'schema_migrations' ORDER BY table_name").All(&pgTables); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(tables, pgTables) {
		t.Fatalf("table drift: SQLite=%v PostgreSQL=%v", tables, pgTables)
	}
	for _, table := range tables {
		var left, right []string
		if err := sqlite.db.Read(t.Context(), "SELECT name FROM pragma_table_info(?)", table).All(&left); err != nil {
			t.Fatal(err)
		}
		if err := postgres.db.Read(t.Context(), "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=?", table).All(&right); err != nil {
			t.Fatal(err)
		}
		sort.Strings(left)
		sort.Strings(right)
		if !reflect.DeepEqual(left, right) {
			t.Fatalf("column drift for %s: %v != %v", table, left, right)
		}
	}
}

func TestFinalSchemaConstraintsAndTime(t *testing.T) {
	for _, backend := range []string{"sqlite", "postgres"} {
		t.Run(backend, func(t *testing.T) {
			f := organizationFixture(t, backend)
			now := time.Now().UTC()
			if err := f.db.Exec(t.Context(), "INSERT INTO audit_events(id,action,result,created_at) VALUES(NULL,'probe','success',?)", now); err == nil {
				t.Fatal("null primary identity accepted")
			}
			for _, attempts := range []int{-1, 7} {
				if err := f.db.Exec(t.Context(), "INSERT INTO email_outbox(id,recipient,subject,ciphertext,state,attempts,available_at,expires_at,created_at) VALUES(?,?,?,?,'pending',?,?,?,?)", schemaID(t), "test@example.com", "Probe", "encrypted", attempts, now, now.Add(time.Hour), now); err == nil {
					t.Fatal("invalid attempt count accepted", attempts)
				}
			}
			if err := f.db.Exec(t.Context(), "INSERT INTO email_outbox(id,recipient,subject,ciphertext,state,attempts,available_at,expires_at,created_at) VALUES(?,?,?,?,'sending',1,?,?,?)", schemaID(t), "test@example.com", "Probe", "encrypted", now, now.Add(time.Hour), now); err == nil {
				t.Fatal("sending state without lease accepted")
			}
			if err := f.db.Exec(t.Context(), "INSERT INTO content_site(id,title,description) VALUES(2,'Second','')"); err == nil {
				t.Fatal("second site row accepted")
			}
			organizationID := schemaID(t)
			err := f.db.Atomic(t.Context(), func(tx *database.DB) error {
				if err := tx.Exec(t.Context(), "INSERT INTO organizations(id,name,owner_membership_id,created_at,updated_at) VALUES(?,'Incomplete',?,?,?)", organizationID, schemaID(t), now, now); err != nil {
					t.Fatal("ownership was not deferred until commit", err)
				}
				return nil
			})
			if err == nil {
				t.Fatal("missing owner committed")
			}
			var count int64
			if err := f.db.Read(t.Context(), "SELECT count(*) FROM organizations WHERE id=?", organizationID).Scan(&count); err != nil || count != 0 {
				t.Fatal("failed ownership commit retained data", count, err)
			}
			id := schemaID(t)
			instant := time.Date(2026, 10, 7, 17, 23, 45, 123456000, time.FixedZone("input", 8*3600))
			if err := f.db.Exec(t.Context(), "INSERT INTO audit_events(id,action,result,created_at) VALUES(?,'probe','success',?)", id, instant); err != nil {
				t.Fatal(err)
			}
			var row struct{ CreatedAt time.Time }
			if err := f.db.Read(t.Context(), "SELECT created_at FROM audit_events WHERE id=?", id).One(&row); err != nil || !row.CreatedAt.Equal(instant) {
				t.Fatal("timestamp lost its instant", row.CreatedAt, err)
			}
		})
	}
}

func schemaID(t *testing.T) string {
	t.Helper()
	id, err := cryptoutil.NewID()
	if err != nil {
		t.Fatal(err)
	}
	return id
}
