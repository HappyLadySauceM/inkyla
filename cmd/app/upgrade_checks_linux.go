package app

import (
	"context"
	"database/sql"
	"errors"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"log"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

func (m *manager) backup(ctx context.Context, dir string) error {
	job := &m.Jobs[0]
	job.Backup = "upgrade-" + job.ID
	if err := m.phase("backup"); err != nil {
		return err
	}
	path := backupDir + "/" + job.Backup
	ctx, cancel := context.WithTimeout(ctx, 30*time.Minute)
	defer cancel()
	backup := m.api(ctx, dir, "backup", "--destination", path)
	backup.Stderr = os.Stderr
	if err := backup.Run(); err != nil {
		return err
	}
	manifest, root, err := readBackupArchive(ctx, path)
	if err != nil {
		return err
	}
	if manifest.Driver != m.cfg.Database.Driver {
		return errors.Join(root.Close(), errors.New("backup driver mismatch"))
	}
	return root.Close()
}

func (m *manager) schemaMatches(ctx context.Context, dir string) bool {
	if m.cfg.Database.Driver == "postgres" {
		pool, err := sql.Open("pgx", database.PostgreSQLDSN(m.cfg.Database))
		if err != nil {
			return false
		}
		defer pool.Close()
		return checkSchema(ctx, pool, dir, "postgres")
	}
	path := m.cfg.Database.Path
	for _, ext := range []string{"-wal", "-journal"} {
		if stat, err := os.Stat(path + ext); !os.IsNotExist(err) && (err != nil || stat.Size() != 0) {
			return false
		}
	}
	_, pool, err := database.OpenSQLiteSnapshot(ctx, path)
	if err != nil {
		return false
	}
	defer pool.Close()
	return checkSchema(ctx, pool, dir, "sqlite")
}
func checkSchema(ctx context.Context, pool *sql.DB, dir, driver string) bool {
	var want map[string]string
	var err error
	query := "SELECT name,checksum FROM schema_migrations"
	if driver == "postgres" {
		want, err = migrationFiles(filepath.Join(dir, "sql", "migrations"), false)
		query = "SELECT version || '.sql', checksum FROM public.schema_migrations"
	} else {
		want, err = releaseMigrations(dir)
	}
	if err != nil {
		return false
	}
	rows, err := pool.QueryContext(ctx, query)
	if err != nil {
		return false
	}
	defer rows.Close()
	actual := map[string]string{}
	for rows.Next() {
		var name, hash string
		if rows.Scan(&name, &hash) != nil {
			return false
		}
		actual[name] = hash
	}
	return rows.Err() == nil && maps.Equal(want, actual)
}

func validCandidate(active, next buildInfo, job version.Job) bool {
	if job.From != active.Version || job.Version != next.Version {
		return false
	}
	if version.CanAdvance(active.Version, next.Version) {
		return active.Edition == next.Edition
	}
	return job.Actor != "1panel" && version.CanStage(active.info(), job.Target) &&
		((active.Version == next.Version && next.Edition == "pro") || (active.Version != next.Version && active.Edition == next.Edition))
}

func (m *manager) verify(ctx context.Context, compatible bool) error {
	job := m.Jobs[0]
	dir := updatesDir + "/" + job.ID
	old := updatesDir + "/" + m.Current
	info, err := readBuild(dir)
	if err != nil || !validCandidate(m.Build, info, job) || (m.Pending != nil && *m.Pending != info) {
		return errors.New("invalid staged release")
	}
	if m.cfg.Database.Driver == "sqlite" {
		if stat, err := os.Stat(m.cfg.Database.Path); err != nil || !stat.Mode().IsRegular() || stat.Size() == 0 {
			return errors.New("missing database during activation")
		}
	}
	m.Pending = &info
	if err := m.phase("verifying"); err != nil {
		return err
	}
	// Edition swaps cannot change either catalog. Only signed forward updates can need DDL.
	// 同版切换禁止变更迁移，只有跨版本更新才可能需要执行新的 SQL。
	var activate *os.File
	if m.cfg.Database.Driver == "postgres" && m.Build.Version != info.Version && !m.schemaMatches(ctx, dir) {
		args := []string{"--dir", filepath.Join(dir, "sql", "migrations")}
		if m.config != "" {
			args = append(args, "--config", m.config)
		}
		cmd := exec.CommandContext(ctx, filepath.Join(dir, "api", "migrate"), args...)
		asUser(cmd, 10001)
		err = cmd.Run()
	}
	if err == nil {
		activate, err = m.start(ctx, dir, true)
	}
	if err != nil {
		log.Printf("candidate failed: %v", err)

		if ctx.Err() != nil {
			return ctx.Err()
		}
		if compatible && m.schemaMatches(ctx, old) {
			if _, err = m.start(ctx, old, false); err == nil {
				build, _ := readBuild(old)
				if probeBuild(ctx, build) == nil {
					return m.phase("rolled_back")
				}
				m.pair.stop()
				m.pair = nil
			}
		}
		if err = m.phase("recovery"); err != nil {
			return err
		}
		log.Print("manual recovery required; inspect launcher --status")
		<-ctx.Done()
		return ctx.Err()
	}
	defer activate.Close()
	m.Previous, m.Current = m.Current, job.ID
	m.Build = info
	if err = m.phase("success"); err != nil {
		return err
	}
	_, err = activate.Write([]byte{1})
	return err
}
