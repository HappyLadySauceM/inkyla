// Package sqlite applies embedded, checksum-protected SQLite migrations.
// Package sqlite 执行内嵌且具有校验和保护的 SQLite 迁移。
package sqlite

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"embed"
	"errors"
	"fmt"

	"github.com/HappyLadySauceM/inkyla/sql/catalog"
)

//go:embed *.sql
var migrations embed.FS

//go:embed atlas.sum
var reviewed []byte

// Apply migrates within one immediate transaction and rejects changed applied SQL.
// Apply 在一个立即写事务中迁移，并拒绝已应用 SQL 发生变更。
func Apply(ctx context.Context, db *sql.DB) error {
	return apply(ctx, db, false)
}

// ApplyForStartup refuses to upgrade an existing pre-V3 site in place.
// ApplyForStartup 禁止服务在启动时原地改写旧版站点。
func ApplyForStartup(ctx context.Context, db *sql.DB) error {
	return apply(ctx, db, true)
}

func apply(ctx context.Context, db *sql.DB, startup bool) (result error) {
	files, err := catalog.Read(migrations, true)
	if err != nil {
		return err
	}
	if err = catalog.Verify(files, reviewed); err != nil {
		return err
	}
	// Rebuilding users must not cascade deletes into dependent tables. Check all references before commit.
	// 重建用户表时避免级联删除关联数据，提交前检查全部外键。
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	if _, err = conn.ExecContext(ctx, "PRAGMA foreign_keys=OFF"); err != nil {
		return err
	}
	defer func() {
		_, restoreErr := conn.ExecContext(context.Background(), "PRAGMA foreign_keys=ON")
		result = errors.Join(result, restoreErr)
	}()
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY,checksum text NOT NULL)"); err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, "SELECT name,checksum FROM schema_migrations")
	if err != nil {
		return err
	}
	defer rows.Close()
	applied := make(map[string]string)
	for rows.Next() {
		var n, h string
		if err = rows.Scan(&n, &h); err != nil {
			return err
		}
		applied[n] = h
	}
	if err = rows.Err(); err != nil {
		return err
	}
	names := make([]string, 0, len(files))
	hashes := make(map[string]string, len(files))
	for _, f := range files {
		names = append(names, f.Name())
		hashes[f.Name()] = fmt.Sprintf("%x", sha256.Sum256(f.Bytes()))
	}
	if err = catalog.Prefix(names, applied, hashes); err != nil {
		return fmt.Errorf("invalid SQLite migration history: %w", err)
	}
	if startup && len(applied) > 0 && applied["051_home_background.sql"] == "" {
		return errors.New("pre-V3 SQLite site: restore a v2.7.0 archive to a new directory before startup")
	}
	for _, e := range files[len(applied):] {
		body, sum := e.Bytes(), hashes[e.Name()]
		if _, err = tx.ExecContext(ctx, string(body)); err != nil {
			return fmt.Errorf("apply SQLite migration %s: %w", e.Name(), err)
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO schema_migrations (name,checksum) VALUES (?,?)", e.Name(), sum); err != nil {
			return err
		}
	}
	var broken int
	if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM pragma_foreign_key_check").Scan(&broken); err != nil {
		return err
	}
	if broken != 0 {
		return fmt.Errorf("SQLite foreign key violations: %d", broken)
	}
	return tx.Commit()
}
