package assembly_test

import (
	"bytes"
	"encoding/base64"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/HappyLadySauceM/inkyla/cmd/app/assembly"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	contentinfra "github.com/HappyLadySauceM/inkyla/internal/content/infrastructure"
	media "github.com/HappyLadySauceM/inkyla/internal/media/application"
	migrations "github.com/HappyLadySauceM/inkyla/sql/sqlite"
)

func TestHomeBackgroundUpgradeAndReferences(t *testing.T) {
	for _, backend := range []string{"sqlite", "postgres"} {
		t.Run(backend, func(t *testing.T) {
			f := organizationFixture(t, backend)
			org, owner := organizationOwner(t, f)
			// Recreate the previous schema with a populated site in this test's temporary database.
			// 在临时测试库中还原旧版本结构并写入已有站点。
			exec := func(query string) {
				t.Helper()
				if err := f.db.Exec(t.Context(), query); err != nil {
					t.Fatal(err)
				}
			}
			exec("ALTER TABLE content_site DROP COLUMN home_background_asset_id")
			exec("INSERT INTO content_site(id,title,description,version,home_animations) VALUES(1,'Existing','Old site',12,false)")
			if backend == "sqlite" {
				exec("ALTER TABLE users DROP COLUMN reading_locale; ALTER TABLE users DROP COLUMN admin_locale; DROP TABLE content_term_uses; DROP TABLE content_labels; DROP TABLE agent_jobs; DROP TABLE content_publications; DROP TABLE content_translation_revisions; DROP TABLE content_translations; DROP TABLE content_languages; ALTER TABLE content_articles DROP COLUMN source_locale; ALTER TABLE content_pages DROP COLUMN source_locale; DROP INDEX content_retired_revisions; ALTER TABLE content_revisions DROP COLUMN retired_at; ALTER TABLE identity_mcp_state DROP COLUMN version; ALTER TABLE identity_mcp_tokens DROP COLUMN version; DELETE FROM schema_migrations WHERE name IN ('058_mcp_versions.sql','057_revision_retention.sql','051_home_background.sql','052_languages.sql','053_language_preferences.sql','054_publications.sql','055_jobs.sql','056_labels.sql')")
				pool := f.db.Pool()
				if err := migrations.Apply(f.ctx, pool); err != nil {
					t.Fatal(err)
				}
			} else {
				body, err := os.ReadFile("../../../sql/migrations/content/059_home_background.sql")
				if err != nil {
					t.Fatal(err)
				}
				exec(string(body))
			}

			blog := content.New(assembly.NewContentWork(f.db), contentinfra.NewStore(f.db))
			check := func(version int64, id string) content.Site {
				t.Helper()
				site, err := blog.Site(f.ctx)
				if err != nil || site.Title != "Existing" || site.Description != "Old site" || site.Version != version ||
					site.HomeAnimations == nil || *site.HomeAnimations || site.HomeBackgroundID() != id {
					t.Fatalf("site after update: %+v, %v", site, err)
				}
				return site
			}
			site := check(12, "")
			save := func(id *string, expected error) {
				t.Helper()
				site.HomeBackgroundAssetID = id
				if err := blog.SaveSite(f.ctx, owner, org, site); !errors.Is(err, expected) {
					t.Fatalf("saving background: got %v, want %v", err, expected)
				}
			}
			save(new("https://external.example/image.jpg"), content.ErrInvalid)
			files, err := media.New(assembly.NewMediaWork(f.db), mediaBytes(t, "local"), media.Limits{MaxFileBytes: 200, QuotaBytes: 1000, UploadTimeout: time.Minute})
			if err != nil {
				t.Fatal(err)
			}
			upload := func(name string, body []byte) media.AssetView {
				t.Helper()
				up, e := files.Begin(f.ctx, media.UploadCommand{ActorID: owner, OrganizationID: org, Name: name, Size: int64(len(body))})
				if e != nil {
					t.Fatal(e)
				}
				asset, e := files.UploadBytes(f.ctx, owner, org, up.ID, bytes.NewReader(body))
				if e != nil {
					t.Fatal(e)
				}
				save(&asset.ID, media.ErrForbidden)
				asset, e = files.Update(f.ctx, media.Mutation{ActorID: owner, OrganizationID: org, ID: asset.ID, ExpectedGeneration: asset.Generation, Visibility: "public"})
				if e != nil {
					t.Fatal(e)
				}
				return asset
			}
			document := upload("text.txt", []byte("not an image"))
			save(&document.ID, media.ErrInvalid)
			image, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6SAAAAAASUVORK5CYII=")
			if err != nil {
				t.Fatal(err)
			}
			background := upload("mountain.png", image)
			save(&background.ID, nil)
			site = check(13, background.ID)
			save(nil, nil)
			site = check(14, background.ID)
			remove := media.Mutation{ActorID: owner, OrganizationID: org, ID: background.ID, ExpectedGeneration: background.Generation}
			if err = files.Delete(f.ctx, remove); !errors.Is(err, media.ErrReferenced) {
				t.Fatal("active background was not protected", err)
			}
			save(new(""), nil)
			check(15, "")
			if err = files.Delete(f.ctx, remove); err != nil {
				t.Fatal("clearing the background did not release the file", err)
			}
		})
	}
}
