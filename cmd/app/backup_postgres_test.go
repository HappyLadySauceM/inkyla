package app

import (
	"slices"
	"strings"
	"testing"

	"github.com/HappyLadySauceM/inkyla/pkg/config"
)

func TestPostgresArchiveToolsIsolateCredentials(t *testing.T) {
	t.Setenv("KNOWLEDGE_CORE_ACCESS_ENCRYPTION_KEY", "not-for-tools")
	t.Setenv("PGOPTIONS", "not-for-tools")
	cfg := config.DatabaseConfig{Host: "db", Port: 5432, Name: "blog", User: "owner", Password: "temporary-secret"}
	for _, server := range []int{160001, 170001, 180001} {
		cmd := pgTool(t.Context(), cfg, server, "pg_dump", "--no-password")
		if strings.Contains(cmd.String(), cfg.Password) || strings.Contains(strings.Join(cmd.Env, "\n"), "not-for-tools") || !slices.Contains(cmd.Env, "PGPASSWORD="+cfg.Password) {
			t.Fatal("unexpected PostgreSQL process arguments or environment")
		}
	}
	if (backupManifest{Driver: "postgres"}).databaseFile() != "database.dump" || (backupManifest{Driver: "sqlite"}).databaseFile() != "database.sqlite" {
		t.Fatal("database engines share an archive path")
	}
}
