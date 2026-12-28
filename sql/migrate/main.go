// Package main provides a checksum-verified, advisory-locked PostgreSQL migration CLI.
// Package main 提供校验迁移和 advisory lock 保护的 PostgreSQL 迁移命令。
package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"regexp"
	"strings"
	"syscall"
	"time"

	"ariga.io/atlas/sql/migrate"
	inventory "github.com/HappyLadySauceM/inkyla/sql"
	"github.com/HappyLadySauceM/inkyla/sql/catalog"
	"github.com/jackc/pgx/v5"

	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/HappyLadySauceM/inkyla/pkg/logging"
)

const migrationLockID int64 = 6431702489026314811

var schemaNamePattern = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_]*$`)

type migrationFile struct {
	version  string
	sql      string
	checksum string
}

// main loads PostgreSQL settings and exits nonzero for every failed migration.
// main 加载 PostgreSQL 配置，并在迁移失败时返回非零退出码。
func main() {
	if err := runCLI(); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}
}

// runCLI validates flags and delegates one bounded run to the migration engine.
// runCLI 校验命令行参数并将本次有时限的运行交给迁移引擎。
func runCLI() error {
	configPath := flag.String("config", "", "Path to a YAML configuration file")
	migrationsDir := flag.String("dir", "sql/migrations", "Root directory containing numbered SQL migrations")
	flag.Parse()
	if strings.TrimSpace(*migrationsDir) == "" {
		return errors.New("migration directory cannot be empty")
	}
	cfg, err := loadDatabaseConfig(*configPath)
	if err != nil {
		return err
	}
	// The migration CLI never changes severity; the level variable is discarded.
	// 迁移 CLI 不会改变日志级别，因此忽略级别变量。
	log, _, err := logging.New("info", os.Stderr)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()
	return runMigrations(ctx, cfg, *migrationsDir, log)
}

// runMigrations holds one session lock and one transaction per migration file.
// runMigrations 持有一个会话锁，并对每份迁移文件使用独立事务。
func runMigrations(ctx context.Context, cfg config.DatabaseConfig, migrationsDir string, log *slog.Logger) (retErr error) {
	files, err := loadMigrations(migrationsDir)
	if err != nil {
		return err
	}
	if err = verifyMigrations(files); err != nil {
		return err
	}
	return runMigrationsInSchema(ctx, cfg, files, log, "public")
}

// runMigrationsInSchema isolates migration bookkeeping within one validated PostgreSQL schema.
// runMigrationsInSchema 在经过校验的 PostgreSQL schema 中隔离迁移记录。
func runMigrationsInSchema(ctx context.Context, cfg config.DatabaseConfig, files []migrationFile, log *slog.Logger, schema string) (retErr error) {
	if ctx == nil || log == nil {
		return errors.New("migration context and logger are required")
	}
	if !schemaNamePattern.MatchString(schema) {
		return errors.New("migration schema must be a plain SQL identifier")
	}
	if err := cfg.Validate(); err != nil {
		return fmt.Errorf("validate database configuration: %w", err)
	}
	dsn := database.PostgreSQLDSN(cfg)
	connCfg, err := pgx.ParseConfig(dsn)
	if err != nil {
		return errors.New("parse PostgreSQL connection configuration")
	}
	connCfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	if connCfg.RuntimeParams == nil {
		connCfg.RuntimeParams = make(map[string]string)
	}
	connCfg.RuntimeParams["search_path"] = schema
	conn, err := pgx.ConnectConfig(ctx, connCfg)
	if err != nil {
		return fmt.Errorf("connect to PostgreSQL for migrations: %w", err)
	}
	defer func() {
		closeCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := conn.Close(closeCtx); err != nil {
			retErr = errors.Join(retErr, fmt.Errorf("release PostgreSQL migration connection: %w", err))
		}
	}()
	if err := conn.Ping(ctx); err != nil {
		return fmt.Errorf("connect to PostgreSQL for migrations: %w", err)
	}
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, migrationLockID); err != nil {
		return fmt.Errorf("acquire migration lock: %w", err)
	}
	defer func() {
		unlockCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := conn.Exec(unlockCtx, `SELECT pg_advisory_unlock($1)`, migrationLockID); err != nil {
			retErr = errors.Join(retErr, fmt.Errorf("release migration lock: %w", err))
		}
	}()
	if _, err := conn.Exec(ctx, `
CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    baseline_major INTEGER NOT NULL DEFAULT 3 CHECK (baseline_major = 3),
    checksum CHAR(64) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`); err != nil {
		return fmt.Errorf("create migration tracking table: %w", err)
	}
	rows, err := conn.Query(ctx, "SELECT version, checksum FROM schema_migrations")
	if err != nil {
		return fmt.Errorf("read migration ledger: %w", err)
	}
	applied := make(map[string]string)
	for rows.Next() {
		var v, h string
		if err = rows.Scan(&v, &h); err != nil {
			rows.Close()
			return err
		}
		applied[v] = h
	}
	if err = rows.Err(); err != nil {
		return err
	}
	names := make([]string, 0, len(files))
	hashes := make(map[string]string, len(files))
	for _, f := range files {
		names = append(names, f.version)
		hashes[f.version] = f.checksum
	}
	if err = catalog.Prefix(names, applied, hashes); err != nil {
		return err
	}
	// The marker distinguishes interrupted V3 initialization from a pre-V3 ledger.
	// 通过新账本的标记区分中断的 V3 初始化和旧站，拒绝原地更新旧库。
	if len(applied) > 0 && applied["content/059_home_background"] == "" {
		var marked bool
		if err := conn.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='schema_migrations'::regclass AND attname='baseline_major' AND NOT attisdropped)`).Scan(&marked); err != nil {
			return err
		}
		if !marked {
			return errors.New("pre-V3 PostgreSQL database: use an independent V3 environment")
		}
	}
	for _, file := range files[len(applied):] {
		tx, err := conn.Begin(ctx)
		if err != nil {
			return fmt.Errorf("begin transaction for migration %s: %w", file.version, err)
		}
		if _, err := tx.Exec(ctx, file.sql); err != nil {
			rollbackErr := tx.Rollback(ctx)
			return errors.Join(fmt.Errorf("execute migration %s: %w", file.version, err), rollbackErr)
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)`, file.version, file.checksum); err != nil {
			rollbackErr := tx.Rollback(ctx)
			return errors.Join(fmt.Errorf("record migration %s: %w", file.version, err), rollbackErr)
		}
		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("commit migration %s: %w", file.version, err)
		}
		log.InfoContext(ctx, "SQL migration applied", "version", file.version)
	}
	log.InfoContext(ctx, "SQL migrations completed", "count", len(files))
	return nil
}

// loadMigrations validates, hashes, and numerically sorts every recursive SQL migration.
// loadMigrations 校验、计算校验和，并按数字版本排序所有递归扫描到的 SQL 迁移。
func loadMigrations(root string) ([]migrationFile, error) {
	if strings.TrimSpace(root) == "" {
		return nil, errors.New("migration directory cannot be empty")
	}
	entries, err := catalog.Read(os.DirFS(root), false)
	if err != nil {
		return nil, err
	}
	files := make([]migrationFile, 0, len(entries))
	for _, f := range entries {
		files = append(files, migrationFile{version: strings.TrimSuffix(f.Name(), ".sql"), sql: string(f.Bytes()), checksum: fmt.Sprintf("%x", sha256.Sum256(f.Bytes()))})
	}
	return files, nil
}

// Verify the exact in-memory SQL, independent of subsequent filesystem changes.
// 核验实际执行的内存副本，避免校验后重新读盘。
func verifyMigrations(files []migrationFile) error {
	entries := make([]migrate.File, 0, len(files))
	for _, f := range files {
		entries = append(entries, migrate.NewLocalFile(f.version+".sql", []byte(f.sql)))
	}
	return catalog.Verify(entries, []byte(inventory.PostgreSQL))
}
