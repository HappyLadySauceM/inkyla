package sqlite

import (
	"database/sql"
	"testing"

	_ "modernc.org/sqlite"
)

func TestRejectUnknownOrEditedLedgerBeforeDDL(t *testing.T) {
	for name, query := range map[string]string{
		"unknown": "INSERT INTO schema_migrations VALUES ('999_newer.sql','unknown')",
		"gap":     "DELETE FROM schema_migrations WHERE name='001_foundation.sql'",
		"edit":    "UPDATE schema_migrations SET checksum='changed' WHERE name='001_foundation.sql'",
	} {
		t.Run(name, func(t *testing.T) {
			db, err := sql.Open("sqlite", ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			db.SetMaxOpenConns(1)
			for range 2 {
				if err = Apply(t.Context(), db); err != nil {
					t.Fatal(err)
				}
			}
			if _, err = db.Exec(query); err != nil {
				t.Fatal(err)
			}
			if Apply(t.Context(), db) == nil {
				t.Fatal("invalid ledger accepted")
			}
			var fk int
			if err = db.QueryRow("PRAGMA foreign_keys").Scan(&fk); err != nil || fk != 1 {
				t.Fatal("foreign keys not restored", err)
			}
		})
	}
}

func TestStartupDoesNotMigrateLegacySite(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	for range 2 {
		if err := ApplyForStartup(t.Context(), db); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec("ALTER TABLE content_site DROP COLUMN home_background_asset_id; ALTER TABLE users DROP COLUMN reading_locale; ALTER TABLE users DROP COLUMN admin_locale; DROP TABLE content_term_uses; DROP TABLE content_labels; DROP TABLE agent_jobs; DROP TABLE content_publications; DROP TABLE content_translation_revisions; DROP TABLE content_translations; DROP TABLE content_languages; ALTER TABLE content_articles DROP COLUMN source_locale; ALTER TABLE content_pages DROP COLUMN source_locale; DELETE FROM schema_migrations WHERE name IN ('051_home_background.sql','052_languages.sql','053_language_preferences.sql','054_publications.sql','055_jobs.sql','056_labels.sql')"); err != nil {
		t.Fatal(err)
	}
	if err := ApplyForStartup(t.Context(), db); err == nil {
		t.Fatal("legacy startup accepted")
	}
	var n int
	if err := db.QueryRow("SELECT count(*) FROM pragma_table_info('content_site') WHERE name='home_background_asset_id'").Scan(&n); err != nil || n != 0 {
		t.Fatal("old schema modified", err)
	}
	if err := Apply(t.Context(), db); err != nil {
		t.Fatal(err)
	}
}
