package app

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	appoptions "github.com/HappyLadySauceM/inkyla/cmd/app/options"
	"github.com/HappyLadySauceM/inkyla/cmd/app/svc"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	identity "github.com/HappyLadySauceM/inkyla/internal/identity/application"
	media "github.com/HappyLadySauceM/inkyla/internal/media/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/HappyLadySauceM/inkyla/sql/catalog"
)

type failingRestoreBytes struct {
	recoveryBytes
	puts int
}

func (b *failingRestoreBytes) Put(ctx context.Context, key, name string, size int64, body io.Reader) (media.ObjectInfo, error) {
	info, err := b.recoveryBytes.Put(ctx, key, name, size, body)
	b.puts++
	if err == nil && b.puts == 2 {
		err = errors.New("injected failure after actual byte write")
	}
	return info, err
}

func TestSQLiteArchiveCopiesVerifiedCurrentAndStagedBytesAndCleansFailure(t *testing.T) {
	ctx := context.Background()
	cfg := appoptions.NewOptions().RuntimeConfig()
	cfg.Database.Path = filepath.Join(t.TempDir(), "source.db")
	cfg.Media.LocalRoot = filepath.Join(t.TempDir(), "source-bytes")
	service, err := svc.NewServiceContext(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = service.Close() })
	owner, err := service.Identity.InitializeOwner(ctx, identity.InitializeCommand{Username: "Owner", Email: "archive@example.com", Password: "Long!ArchiveOwner97", DisplayName: "Archive owner", OrganizationName: "Archive organization"})
	if err != nil {
		t.Fatal(err)
	}
	begin := func(name, body, id string, generation int64) media.UploadView {
		t.Helper()
		reservation, err := service.Media.Begin(ctx, media.UploadCommand{OrganizationID: owner.OrganizationID, ActorID: owner.UserID, Name: name, Size: int64(len(body)), AssetID: id, ExpectedGeneration: generation})
		if err != nil {
			t.Fatal(err)
		}
		return reservation
	}
	first := begin("source.txt", "first generation", "", 0)
	asset, err := service.Media.UploadBytes(ctx, owner.UserID, owner.OrganizationID, first.ID, strings.NewReader("first generation"))
	if err != nil {
		t.Fatal(err)
	}
	replacement := begin("source.txt", "current generation", asset.ID, 1)
	asset, err = service.Media.UploadBytes(ctx, owner.UserID, owner.OrganizationID, replacement.ID, strings.NewReader("current generation"))
	if err != nil {
		t.Fatal(err)
	}
	document, err := service.Content.Create(ctx, content.ArticleCommand{OrganizationID: owner.OrganizationID, ActorID: owner.UserID, Title: "Restored references", Slug: "restored-references", Body: "[byte reference](asset:" + asset.ID + ")", Visibility: "private"})
	if err != nil {
		t.Fatal(err)
	}
	staged := begin("pending.txt", "verified pending", "", 0)
	if _, err = service.Media.StageUpload(ctx, owner.UserID, owner.OrganizationID, staged.ID, strings.NewReader("verified pending")); err != nil {
		t.Fatal(err)
	}
	pending := begin("unwritten.txt", "not uploaded", "", 0)
	_ = pending
	destination := filepath.Join(t.TempDir(), "recovery")
	t.Setenv("KNOWLEDGE_CORE_MEDIA_LOCAL_ROOT", cfg.Media.LocalRoot)
	command := newBackupCommand()
	command.SetOut(io.Discard)
	command.SetErr(io.Discard)
	command.SetArgs([]string{"--sqlite-path", cfg.Database.Path, "--destination", destination})
	if err = command.Execute(); !errors.Is(err, database.ErrSQLiteMaintenanceBusy) {
		t.Fatal("live service backup was not excluded", err)
	}
	if err = service.Close(); err != nil {
		t.Fatal(err)
	}
	command = newBackupCommand()
	command.SetOut(io.Discard)
	command.SetErr(io.Discard)
	command.SetArgs([]string{"--sqlite-path", cfg.Database.Path, "--destination", destination, "--cache-driver", "redis", "--redis-port", "1"})
	if err = command.Execute(); err != nil {
		t.Fatal("archive depended on unavailable cache", err)
	}
	data, err := os.ReadFile(filepath.Join(destination, "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest backupManifest
	if err = json.Unmarshal(data, &manifest); err != nil {
		t.Fatal(err)
	}
	if manifest.Version != 1 || !manifest.KeysProtectedSeparately || len(manifest.Objects) != 2 {
		t.Fatal("required generation inventory incorrect", manifest)
	}
	snapshot, err := digestArchiveFile(ctx, filepath.Join(destination, "database.sqlite"))
	if err != nil || snapshot != manifest.Database {
		t.Fatal("database hash incorrect", snapshot, err)
	}
	for _, object := range manifest.Objects {
		copied, err := digestArchiveFile(ctx, filepath.Join(destination, "objects", object.Key))
		if err != nil || copied.Size != object.Size || copied.Digest != object.Digest {
			t.Fatal("actual archived bytes mismatch", object, err)
		}
		if object.UploadID == "" && (object.AssetID != asset.ID || object.Generation != 2) {
			t.Fatal("retired generation was copied", object)
		}
	}
	// A corrupt object cannot produce a completion manifest or keep the maintenance barrier locked.
	// 损坏对象不能产生完成归档；失败后清理输出并释放维护屏障，允许明确重试。
	target := manifest.Objects[0]
	original, err := os.ReadFile(filepath.Join(cfg.Media.LocalRoot, target.Key))
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(cfg.Media.LocalRoot, target.Key), []byte("corrupt"), 0600); err != nil {
		t.Fatal(err)
	}
	failed := filepath.Join(t.TempDir(), "failed")
	command = newBackupCommand()
	command.SetOut(io.Discard)
	command.SetErr(io.Discard)
	command.SetArgs([]string{"--sqlite-path", cfg.Database.Path, "--destination", failed})
	if err = command.Execute(); err == nil {
		t.Fatal("corrupt bytes archived")
	}
	if _, err = os.Stat(failed); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("failed archive remained published", err)
	}
	if err = os.WriteFile(filepath.Join(cfg.Media.LocalRoot, target.Key), original, 0600); err != nil {
		t.Fatal(err)
	}
	lease, err := database.AcquireSQLiteMaintenance(cfg.Database.Path, true)
	if err != nil {
		t.Fatal("failed archive retained barrier", err)
	}
	if err = lease.Close(); err != nil {
		t.Fatal(err)
	}
	db, pool, err := database.Open(ctx, cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	bytes, err := openBackupBytes(ctx, cfg.Media)
	if err != nil {
		t.Fatal(err)
	}
	defer bytes.Close()
	if err = createSQLiteArchive(ctx, db, pool, bytes, failed); err != nil {
		t.Fatal("explicit retry failed", err)
	}
	if err = createSQLiteArchive(ctx, db, pool, bytes, failed); err == nil {
		t.Fatal("existing archive overwritten")
	}
	// Inventory omissions fail before installing SQL or any object, even when the remaining files hash correctly.
	// 即使其余文件哈希正确，漏列代次也须在安装 SQL/对象之前拒绝。
	completeData, err := os.ReadFile(filepath.Join(failed, "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var omitted backupManifest
	if err = json.Unmarshal(completeData, &omitted); err != nil {
		t.Fatal(err)
	}
	omitted.Objects = omitted.Objects[:1]
	badData, _ := json.Marshal(omitted)
	if err = os.WriteFile(filepath.Join(failed, "manifest.json"), badData, 0600); err != nil {
		t.Fatal(err)
	}
	missingDatabase := filepath.Join(t.TempDir(), "must-remain-absent.db")
	missingBytes := filepath.Join(t.TempDir(), "must-remain-empty")
	t.Setenv("KNOWLEDGE_CORE_MEDIA_LOCAL_ROOT", missingBytes)
	rejected := newRestoreCommand()
	rejected.SetOut(io.Discard)
	rejected.SetErr(io.Discard)
	rejected.SetArgs([]string{"--source", failed, "--sqlite-path", missingDatabase})
	if err = rejected.Execute(); err == nil {
		t.Fatal("missing byte generation accepted")
	}
	if _, err = os.Stat(missingDatabase); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("invalid archive installed database", err)
	}
	if entries, err := os.ReadDir(missingBytes); err != nil || len(entries) != 0 {
		t.Fatal("invalid archive wrote objects", entries, err)
	}
	if err = os.WriteFile(filepath.Join(failed, "manifest.json"), completeData, 0600); err != nil {
		t.Fatal(err)
	}
	partialConfig := cfg.Media
	partialConfig.LocalRoot = filepath.Join(t.TempDir(), "partial-bytes")
	partialBytes, err := openBackupBytes(ctx, partialConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer partialBytes.Close()
	parsed, root, err := readBackupArchive(ctx, failed)
	if err != nil {
		t.Fatal(err)
	}
	partialDatabase := filepath.Join(t.TempDir(), "partial.db")
	if err = restoreSQLiteArchive(ctx, root, parsed, &failingRestoreBytes{recoveryBytes: partialBytes}, partialDatabase, false); err == nil {
		t.Fatal("injected transfer failure succeeded")
	}
	if err = root.Close(); err != nil {
		t.Fatal(err)
	}
	if empty, err := partialBytes.Empty(ctx); err != nil || !empty {
		t.Fatal("failed transfer kept copied byte generations", empty, err)
	}
	if _, err = os.Stat(partialDatabase); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("failed transfer published database", err)
	}
	restoredConfig := cfg
	restoredConfig.Database.Path = filepath.Join(t.TempDir(), "restored.db")
	restoredConfig.Media.LocalRoot = filepath.Join(t.TempDir(), "restored-bytes")
	t.Setenv("KNOWLEDGE_CORE_MEDIA_LOCAL_ROOT", restoredConfig.Media.LocalRoot)
	restore := newRestoreCommand()
	restore.SetOut(io.Discard)
	restore.SetErr(io.Discard)
	restore.SetArgs([]string{"--source", failed, "--sqlite-path", restoredConfig.Database.Path, "--cache-driver", "redis", "--redis-port", "1"})
	if err = restore.Execute(); err != nil {
		t.Fatal("empty-environment restoration failed", err)
	}
	restored, err := svc.NewServiceContext(ctx, restoredConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	if _, err = restored.Identity.Login(ctx, identity.LoginCommand{Identifier: "archive@example.com", Password: "Long!ArchiveOwner97"}); err != nil {
		t.Fatal("restored identity did not authenticate", err)
	}
	got, err := restored.Media.Get(ctx, owner.UserID, owner.OrganizationID, asset.ID)
	if err != nil || got.Generation != 2 {
		t.Fatal("asset metadata was not restored", got, err)
	}
	article, err := restored.Content.Get(ctx, content.ArticleQuery{OrganizationID: owner.OrganizationID, ActorID: owner.UserID, ID: document.ID})
	if err != nil || article.Body != document.Body {
		t.Fatal("article reference was not restored", article, err)
	}
	if err = restored.Media.Delete(ctx, media.Mutation{OrganizationID: owner.OrganizationID, ActorID: owner.UserID, ID: asset.ID, ExpectedGeneration: 2}); !errors.Is(err, media.ErrReferenced) {
		t.Fatal("restored references did not protect bytes", err)
	}
	committed, err := restored.Media.CommitUpload(ctx, owner.UserID, owner.OrganizationID, staged.ID)
	if err != nil || committed.ID != staged.AssetID {
		t.Fatal("verified pending bytes were not restored", committed, err)
	}
}

func TestRestoreV270ToNewDirectory(t *testing.T) {
	ctx, base := t.Context(), t.TempDir()
	cfg := appoptions.NewOptions().RuntimeConfig()
	cfg.Database.Path = filepath.Join(base, "old.db")
	cfg.Media.LocalRoot = filepath.Join(base, "old-media")
	t.Setenv("KNOWLEDGE_CORE_DATABASE_PATH", cfg.Database.Path)
	t.Setenv("KNOWLEDGE_CORE_MEDIA_LOCAL_ROOT", cfg.Media.LocalRoot)
	t.Setenv("KNOWLEDGE_CORE_MEDIA_DRIVER", "local")
	t.Setenv("KNOWLEDGE_CORE_DATABASE_DRIVER", "sqlite")
	_, pool, err := database.Open(ctx, cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := pool.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	// Build the historical schema from the first 50 migrations, independently of future V3 migrations.
	// 只用前 50 条迁移重建历史结构，不受后续 V3 迁移影响。
	files, err := catalog.Read(os.DirFS("../../sql/sqlite"), true)
	if err != nil || len(files) < 51 {
		t.Fatal("missing SQLite migration history", err)
	}
	exec("PRAGMA foreign_keys=OFF")
	exec("CREATE TABLE schema_migrations(name TEXT PRIMARY KEY, checksum TEXT NOT NULL)")
	for _, file := range files[:50] {
		exec(string(file.Bytes()))
		exec("INSERT INTO schema_migrations VALUES(?,?)", file.Name(), fmt.Sprintf("%x", sha256.Sum256(file.Bytes())))
	}
	exec("PRAGMA foreign_keys=ON")
	exec("INSERT INTO content_site(id,title,description,version) VALUES(1,'旧站','import',12)")
	const key, body = "0ba0b250-f6ea-4237-9bc4-b9727c1062bf", "v2.7.0 媒体"
	exec("INSERT INTO media_objects(object_key,organization_id,staging_charge) VALUES(?,'org',0)", key)
	exec(`INSERT INTO media_assets(id,organization_id,owner_id,name,mime,kind,visibility,object_key,digest,size,generation)
		VALUES('asset','org','owner','sample.txt','text/plain','document','private',?,?,?,2)`,
		key, fmt.Sprintf("%x", sha256.Sum256([]byte(body))), len(body))
	if err := pool.Close(); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(cfg.Media.LocalRoot, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cfg.Media.LocalRoot, key), []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	source, destination := filepath.Join(base, "archive"), filepath.Join(base, "v3")
	backup := newBackupCommand()
	backup.SetArgs([]string{"--destination", source})
	backup.SetOut(io.Discard)
	if err := backup.ExecuteContext(ctx); err != nil {
		t.Fatal(err)
	}
	digest := func(path string) archiveFile {
		t.Helper()
		got, err := digestArchiveFile(ctx, path)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	archiveDB := filepath.Join(source, "database.sqlite")
	archiveObject := filepath.Join(source, "objects", key)
	originalDB, snapshot, object := digest(cfg.Database.Path), digest(archiveDB), digest(archiveObject)
	run := func(dir string, extra ...string) error {
		restore := newRestoreCommand()
		restore.SetOut(io.Discard)
		restore.SetErr(io.Discard)
		restore.SetArgs(append([]string{"--source", source, "--from-v2.7.0", "--destination", dir}, extra...))
		return restore.ExecuteContext(ctx)
	}
	alias := filepath.Join(base, "alias")
	if err := os.Symlink(source, alias); err != nil {
		t.Fatal(err)
	}
	for _, dir := range []string{"", base, source, cfg.Media.LocalRoot, filepath.Join(alias, "objects", "v3")} {
		if err := run(dir); err == nil {
			t.Fatalf("accepted unsafe destination %q", dir)
		}
	}
	if err := run(destination, "--sqlite-path", cfg.Database.Path); err == nil {
		t.Fatal("accepted conflicting SQLite path")
	}
	if err := run(destination); err != nil {
		t.Fatal(err)
	}
	dbPath := filepath.Join(destination, "knowledge-core.db")
	migrated := digest(dbPath)
	if err := run(destination); !errors.Is(err, os.ErrExist) {
		t.Fatal("repeat import did not reject existing destination", err)
	}
	if digest(cfg.Database.Path) != originalDB || digest(archiveDB) != snapshot || digest(dbPath) != migrated ||
		digest(archiveObject) != object || digest(filepath.Join(cfg.Media.LocalRoot, key)) != object || digest(filepath.Join(destination, "media", key)) != object {
		t.Fatal("source, archive, or restored media changed")
	}
	_, check, err := database.OpenSQLiteSnapshot(ctx, dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer check.Close()
	var title, background string
	var version int
	if err := check.QueryRowContext(ctx, "SELECT title,version,home_background_asset_id FROM content_site").Scan(&title, &version, &background); err != nil || title != "旧站" || version != 12 || background != "" {
		t.Fatal("site records or V3 schema incorrect", title, version, background, err)
	}
	if err := os.WriteFile(archiveObject, []byte(strings.Repeat("x", len(body))), 0600); err != nil {
		t.Fatal(err)
	}
	corrupt := filepath.Join(base, "corrupt")
	if err := run(corrupt); err == nil || !strings.Contains(err.Error(), "SHA-256 mismatch") {
		t.Fatal("accepted corrupted media", err)
	}
	if _, err := os.Stat(filepath.Join(corrupt, "knowledge-core.db")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("corrupted media published a database", err)
	}
	if err := os.WriteFile(archiveObject, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	// Recompute the archive digest so the edited history reaches the upgrade gate.
	// 重算测试归档摘要，确保变更过的迁移历史实际到达迁移校验。
	cfg.Database.Path = archiveDB
	_, edited, err := database.Open(ctx, cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	_, err = edited.ExecContext(ctx, "DELETE FROM schema_migrations WHERE name='050_home_motion.sql'")
	if err = errors.Join(err, edited.Close()); err != nil {
		t.Fatal(err)
	}
	manifestPath := filepath.Join(source, "manifest.json")
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		t.Fatal(err)
	}
	var manifest backupManifest
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatal(err)
	}
	manifest.Database = digest(archiveDB)
	raw, err = json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(manifestPath, raw, 0600); err != nil {
		t.Fatal(err)
	}
	rejected := filepath.Join(base, "rejected")
	if err := run(rejected); err == nil || !strings.Contains(err.Error(), "history does not match") {
		t.Fatal("wrong source migration history did not fail at the compatibility gate", err)
	}
	if _, err := os.Stat(filepath.Join(rejected, "knowledge-core.db")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("invalid history published a database", err)
	}
	if entries, err := os.ReadDir(filepath.Join(rejected, "media")); err != nil || len(entries) != 0 {
		t.Fatal("invalid history published objects", err)
	}
}
