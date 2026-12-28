package app

import (
	"errors"
	"fmt"
	"os"

	appoptions "github.com/HappyLadySauceM/inkyla/cmd/app/options"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	sqlitemigrations "github.com/HappyLadySauceM/inkyla/sql/sqlite"
	"github.com/spf13/cobra"
)

func newBackupCommand() *cobra.Command {
	options := appoptions.NewOptions()
	var destination string
	var sqlOnly bool
	command := &cobra.Command{Use: "backup", Short: "Create a complete database and actual-object recovery archive", Args: cobra.NoArgs, RunE: func(cmd *cobra.Command, _ []string) (resultErr error) {
		cfg, _, err := options.Load(cmd)
		if err != nil {
			return err
		}
		if cfg.Database.Driver == "postgres" {
			if sqlOnly {
				return errors.New("--sql-only is available for SQLite only")
			}
			db, pool, err := database.Open(cmd.Context(), cfg.Database)
			if err != nil {
				return err
			}
			defer pool.Close()
			store, err := openBackupBytes(cmd.Context(), cfg.Media)
			if err != nil {
				return err
			}
			defer store.Close()
			return pgBackup(cmd.Context(), cfg.Database, func(snapshot string, server int) error {
				return createArchive(cmd.Context(), db, store, destination, "postgres", func(path string) error { return dumpPostgres(cmd.Context(), cfg.Database, path, snapshot, server) })
			})
		}
		info, err := os.Stat(cfg.Database.Path)
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() || info.Size() == 0 {
			return errors.New("backup source must be an existing nonempty SQLite database")
		}
		lease, err := database.AcquireSQLiteMaintenance(cfg.Database.Path, true)
		if err != nil {
			return err
		}
		defer func() { resultErr = errors.Join(resultErr, lease.Close()) }()
		db, pool, err := database.Open(cmd.Context(), cfg.Database)
		if err != nil {
			return err
		}
		defer func() { resultErr = errors.Join(resultErr, pool.Close()) }()
		if sqlOnly {
			if err = sqlitemigrations.Backup(cmd.Context(), pool, destination); err != nil {
				return err
			}
			fmt.Fprintln(cmd.OutOrStdout(), "SQLite snapshot created (SQL only; attachment bytes and encryption keys are NOT included; not a complete recovery backup)")
			return nil
		}
		bytes, err := openBackupBytes(cmd.Context(), cfg.Media)
		if err != nil {
			return err
		}
		defer func() { resultErr = errors.Join(resultErr, bytes.Close()) }()
		if err = createSQLiteArchive(cmd.Context(), db, pool, bytes, destination); err != nil {
			return err
		}
		fmt.Fprintln(cmd.OutOrStdout(), "SQLite and actual-object archive created and SHA-256 checked. Encryption keys are NOT included: protect and restore them through a separate secured channel.")
		return nil
	}}
	options.AddFlags(command)
	command.Flags().StringVar(&destination, "destination", "", "New recovery archive directory (or new file with --sql-only)")
	command.Flags().BoolVar(&sqlOnly, "sql-only", false, "Export database only: NOT a complete recovery backup")
	if err := command.MarkFlagRequired("destination"); err != nil {
		panic(err)
	}
	return command
}
