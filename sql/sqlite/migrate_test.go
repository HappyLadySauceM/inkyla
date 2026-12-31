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
	if _, err := db.Exec("ALTER TABLE content_site DROP COLUMN home_background_asset_id; ALTER TABLE users DROP COLUMN reading_locale; ALTER TABLE users DROP COLUMN admin_locale; DROP TABLE content_term_uses; DROP TABLE content_labels; DROP TABLE agent_jobs; DROP TABLE content_publications; DROP TABLE content_translation_revisions; DROP TABLE content_translations; DROP TABLE content_languages; ALTER TABLE content_articles DROP COLUMN source_locale; ALTER TABLE content_pages DROP COLUMN source_locale; DROP INDEX content_retired_revisions; ALTER TABLE content_revisions DROP COLUMN retired_at; ALTER TABLE identity_mcp_state DROP COLUMN version; ALTER TABLE identity_mcp_tokens DROP COLUMN version; DELETE FROM schema_migrations WHERE name IN ('058_mcp_versions.sql','057_revision_retention.sql','051_home_background.sql','052_languages.sql','053_language_preferences.sql','054_publications.sql','055_jobs.sql','056_labels.sql')"); err != nil {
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

func TestRevisionRetentionUpgrade(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if err = Apply(t.Context(), db); err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`
 DROP INDEX content_retired_revisions;
 ALTER TABLE content_revisions DROP COLUMN retired_at;
 ALTER TABLE identity_mcp_state DROP COLUMN version; ALTER TABLE identity_mcp_tokens DROP COLUMN version; DELETE FROM schema_migrations WHERE name IN ('058_mcp_versions.sql','057_revision_retention.sql');
 INSERT INTO content_articles(id,organization_id,owner_id,title,slug,body,category,tags,visibility,revision,published_revision,version,created_at,updated_at)
 VALUES ('post','org','owner','Title','slug','','','[]','private',3,1,4,'2026-01-01','2026-02-01');
 INSERT INTO content_revisions(article_id,organization_id,owner_id,title,slug,body,category,tags,visibility,revision,created_at)
 SELECT id,organization_id,owner_id,title,slug,body,category,tags,visibility,n,created_at FROM content_articles CROSS JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3);
 INSERT INTO media_objects(object_key,organization_id,staging_charge) VALUES('key','org',0);
 INSERT INTO media_assets(id,organization_id,owner_id,name,mime,kind,visibility,object_key,digest,size,generation)
 VALUES('file','org','owner','cover.png','image/png','image','public','key','digest',1,1);
 INSERT INTO media_references(organization_id,kind,consumer_id,slot,asset_id,public) VALUES
 ('org','article','post','revision:1','file',false),
 ('org','article','post','revision:2:cover','file',false),
 ('org','article','post','revision:3:cover','file',false),
 ('org','article','post','published','file',true),
 ('org','page','post','revision:2','file',false);`)
	if err != nil {
		t.Fatal(err)
	}
	if err = ApplyForStartup(t.Context(), db); err != nil {
		t.Fatal(err)
	}
	var slots, retired string
	if err = db.QueryRow("SELECT GROUP_CONCAT(slot) FROM (SELECT slot FROM media_references ORDER BY slot)").Scan(&slots); err != nil || slots != "published,revision:2,revision:3:cover" {
		t.Fatal(slots, err)
	}
	if err = db.QueryRow("SELECT GROUP_CONCAT(revision) FROM content_revisions WHERE retired_at IS NOT NULL").Scan(&retired); err != nil || retired != "2" {
		t.Fatal(retired, err)
	}
}

func TestMCPVersionUpgrade(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if err := Apply(t.Context(), db); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`ALTER TABLE identity_mcp_state DROP COLUMN version;
 ALTER TABLE identity_mcp_tokens DROP COLUMN version;
 DELETE FROM schema_migrations WHERE name='058_mcp_versions.sql';
 UPDATE identity_mcp_state SET enabled=1;
 INSERT INTO identity_mcp_tokens(id,actor,security_version,name,digest,scopes,expires) VALUES('token','owner',9,'test','fixture','read',253402300799);`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := ApplyForStartup(t.Context(), db); err != nil {
			t.Fatal(err)
		}
	}
	var count int
	if err := db.QueryRow(`SELECT COUNT(*) FROM identity_mcp_tokens t CROSS JOIN identity_mcp_state s WHERE s.enabled AND s.version=1 AND t.version=1 AND t.security_version=9 AND t.scopes='read' AND t.digest='fixture'`).Scan(&count); err != nil || count != 1 {
		t.Fatal("existing grant changed", err)
	}
}
