package app

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	sqlitemigrations "github.com/HappyLadySauceM/inkyla/sql/sqlite"
)

// newV270Destination reserves a new private directory outside the archive, even through symlink aliases.
// newV270Destination 在归档树外独占创建私有新目录，即使父路径通过符号链接指向归档也会拒绝。
func newV270Destination(archive, destination string) (string, error) {
	source, err := os.Stat(archive)
	if err != nil {
		return "", err
	}
	if !source.IsDir() {
		return "", errors.New("migration requires a complete archive directory")
	}
	absolute, err := filepath.Abs(destination)
	if err != nil {
		return "", err
	}
	parent, err := filepath.EvalSymlinks(filepath.Dir(absolute))
	if err != nil {
		return "", err
	}
	for ancestor := parent; ; ancestor = filepath.Dir(ancestor) {
		info, err := os.Stat(ancestor)
		if err != nil {
			return "", err
		}
		if os.SameFile(source, info) {
			return "", errors.New("migration destination cannot be inside the source archive")
		}
		if ancestor == filepath.Dir(ancestor) {
			break
		}
	}
	dir := filepath.Join(parent, filepath.Base(absolute))
	if err := os.Mkdir(dir, 0700); err != nil {
		return "", fmt.Errorf("migration requires a new destination directory: %w", err)
	}
	return dir, syncBackupDirectory(parent)
}

// Archive format 1 has no app version. Pin the ordered name-NUL-checksum-LF records from the official v2.7.0 image.
// 归档格式 1 不含应用版本，以官方 v2.7.0 镜像生成的有序迁移记录固定兼容边界，格式为名称、NUL、摘要、换行。
const v270HistorySHA256 = "f3486635b25b8948850ffcf922b6bc488fd95d2a071821d31a4a8db59d902ce1"

func verifyV270History(ctx context.Context, db *sql.DB) error {
	rows, err := db.QueryContext(ctx, "SELECT name,checksum FROM schema_migrations ORDER BY name COLLATE BINARY")
	if err != nil {
		return err
	}
	defer rows.Close()
	hash := sha256.New()
	for rows.Next() {
		var name, checksum string
		if err := rows.Scan(&name, &checksum); err != nil {
			return err
		}
		fmt.Fprintf(hash, "%s\x00%s\n", name, checksum)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if hex.EncodeToString(hash.Sum(nil)) != v270HistorySHA256 {
		return errors.New("SQLite migration history does not match v2.7.0")
	}
	return nil
}

func v270RecordCounts(ctx context.Context, db *sql.DB) (counts [10]int64, err error) {
	err = db.QueryRowContext(ctx, `SELECT
		(SELECT count(*) FROM users), (SELECT count(*) FROM organizations),
		(SELECT count(*) FROM content_site), (SELECT count(*) FROM content_articles),
		(SELECT count(*) FROM content_revisions), (SELECT count(*) FROM content_pages),
		(SELECT count(*) FROM content_page_revisions), (SELECT count(*) FROM content_comments),
		(SELECT count(*) FROM media_assets), (SELECT count(*) FROM media_references)`).
		Scan(&counts[0], &counts[1], &counts[2], &counts[3], &counts[4], &counts[5], &counts[6], &counts[7], &counts[8], &counts[9])
	return counts, err
}

// migrateV270Snapshot runs reviewed migrations only on the verified temporary copy. A standalone database
// must contain all committed pages before the restore can verify it immutably and publish by hard link.
// migrateV270Snapshot 仅在核验过的临时副本上执行审核过的迁移。所有已提交页必须写回独立数据库，
// 才能按不可变快照复查并以硬链接发布。
func migrateV270Snapshot(ctx context.Context, path string) (resultErr error) {
	_, db, err := database.Open(ctx, config.DatabaseConfig{Driver: "sqlite", Path: path})
	if err != nil {
		return err
	}
	defer func() { resultErr = errors.Join(resultErr, db.Close()) }()
	var journal string
	if err = db.QueryRowContext(ctx, "PRAGMA journal_mode=DELETE").Scan(&journal); err != nil || journal != "delete" {
		return errors.Join(errors.New("cannot prepare standalone SQLite migration copy"), err)
	}
	if err = verifyV270History(ctx, db); err != nil {
		return err
	}
	before, err := v270RecordCounts(ctx, db)
	if err != nil {
		return err
	}
	if err = sqlitemigrations.Apply(ctx, db); err != nil {
		return err
	}
	after, err := v270RecordCounts(ctx, db)
	if err != nil {
		return err
	}
	if before != after {
		return errors.New("migration changed legacy site record counts")
	}
	return nil
}
