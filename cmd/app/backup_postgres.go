package app

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"strconv"
	"time"

	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

// pgTool gives only the child process the required connection settings. The DSN
// is never included in command line arguments, diagnostics or the backup.
// pgTool 只向子进程传递必要的连接设置，命令行、诊断和备份中不包含连接串。
func pgTool(ctx context.Context, cfg config.DatabaseConfig, server int, name string, args ...string) *exec.Cmd {
	// Use the matching bundled client when available. Native installs supply their own via PATH.
	// 组合镜像按服务端版本选取工具，原生安装由 PATH 提供匹配的客户端。
	dir := "/opt/pg16/bin/"
	if server >= 170000 {
		dir = "/opt/pg18/bin/"
	}
	if _, err := os.Stat(dir + name); err == nil {
		name = dir + name
	}
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Env = []string{
		"PGHOST=" + cfg.Host, "PGPORT=" + strconv.Itoa(cfg.Port), "PGDATABASE=" + cfg.Name,
		"PGUSER=" + cfg.User, "PGPASSWORD=" + cfg.Password, "PGSSLMODE=" + cfg.SSLMode,
		"PGCONNECT_TIMEOUT=10", "PATH=" + os.Getenv("PATH"), "HOME=" + os.Getenv("HOME"),
	}
	return cmd
}

// pgBackup pins the inventory while pg_dump reads the same committed snapshot.
// The dedicated connection avoids starvation when the application pool has one slot.
// pgBackup 使用独立连接锁定附件清单并导出一致快照，避免应用连接池只有一个连接时相互等待。
func pgBackup(ctx context.Context, cfg config.DatabaseConfig, write func(string, int) error) error {
	db, err := sql.Open("pgx", database.PostgreSQLDSN(cfg))
	if err != nil {
		return err
	}
	defer db.Close()
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, "LOCK TABLE public.media_assets, public.media_uploads, public.schema_migrations IN SHARE MODE NOWAIT"); err != nil {
		return errors.New("cannot protect PostgreSQL recovery inventory")
	}
	var snapshot string
	var server int
	if err = tx.QueryRowContext(ctx, "SELECT pg_export_snapshot(), current_setting('server_version_num')::int").Scan(&snapshot, &server); err != nil {
		return err
	}
	return write(snapshot, server)
}

func dumpPostgres(ctx context.Context, cfg config.DatabaseConfig, path, snapshot string, server int) error {
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	cmd := pgTool(ctx, cfg, server, "pg_dump", "--no-password", "--format=custom", "--lock-wait-timeout=15s", "--snapshot="+snapshot)
	cmd.Stdout = out
	if err = errors.Join(cmd.Run(), out.Close()); err != nil {
		return fmt.Errorf("PostgreSQL backup failed: %w", err)
	}
	// Parse and decompress every dump member before allowing a switch.
	// 换包前解析并解压全部数据，避免仅验证归档目录。
	verify := pgTool(ctx, cfg, server, "pg_restore", "--exit-on-error", "--file=-", path)
	verify.Stdout = io.Discard
	if err = verify.Run(); err != nil {
		return fmt.Errorf("PostgreSQL archive validation failed: %w", err)
	}
	return nil
}

// restorePostgres requires a trusted operator-provided archive and an empty dedicated database.
// restorePostgres 只用于运维人员提供的可信备份及独立空库，不由升级器自动执行。
func restorePostgres(ctx context.Context, cfg config.Config, source string) (result error) {
	manifest, root, err := readBackupArchive(ctx, source)
	if err != nil {
		return err
	}
	defer root.Close()
	if manifest.Driver != "postgres" {
		return errors.New("expected a PostgreSQL backup")
	}
	db, pool, err := database.Open(ctx, cfg.Database)
	if err != nil {
		return err
	}
	defer pool.Close()
	var server int
	if err = pool.QueryRowContext(ctx, "SHOW server_version_num").Scan(&server); err != nil {
		return err
	}
	var empty bool
	if err = pool.QueryRowContext(ctx, `SELECT NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema')`).Scan(&empty); err != nil {
		return err
	}
	if !empty {
		return errors.New("PostgreSQL restore requires a new empty database")
	}
	store, err := openBackupBytes(ctx, cfg.Media)
	if err != nil {
		return err
	}
	defer store.Close()
	if empty, err = store.Empty(ctx); err != nil || !empty {
		return errors.Join(err, errors.New("restore requires a truly empty byte backend"))
	}
	dump, err := root.Open("database.dump")
	if err != nil {
		return err
	}
	defer dump.Close()
	var written []string
	committed := false
	defer func() {
		if committed {
			return
		}
		cleanup, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		for _, key := range written {
			result = errors.Join(result, store.Delete(cleanup, key))
		}
	}()
	if err = restoreObjects(ctx, root, manifest, store, &written); err != nil {
		return err
	}
	cmd := pgTool(ctx, cfg.Database, server, "pg_restore", "--no-password", "--single-transaction", "--exit-on-error", "--no-owner", "--no-privileges", "--dbname=postgresql:///"+url.PathEscape(cfg.Database.Name))
	cmd.Stdin = dump
	if err = cmd.Run(); err != nil {
		return fmt.Errorf("PostgreSQL restore failed: %w", err)
	}
	committed = true
	return verifyInventory(ctx, db, manifest)
}
