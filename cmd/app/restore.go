package app

import (
	"context"
	"errors"
	"fmt"
	appoptions "github.com/HappyLadySauceM/inkyla/cmd/app/options"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/spf13/cobra"
	"os"
	"path/filepath"
	"time"
)

func newRestoreCommand() *cobra.Command {
	options := appoptions.NewOptions()
	var source string
	command := &cobra.Command{Use: "restore", Short: "Restore a trusted database/object archive into an empty environment", Args: cobra.NoArgs, RunE: func(cmd *cobra.Command, _ []string) (resultErr error) {
		cfg, _, err := options.Load(cmd)
		if err != nil {
			return err
		}
		if cfg.Database.Driver == "postgres" {
			return restorePostgres(cmd.Context(), cfg, source)
		}
		lease, err := database.AcquireSQLiteMaintenance(cfg.Database.Path, true)
		if err != nil {
			return err
		}
		defer func() { resultErr = errors.Join(resultErr, lease.Close()) }()
		manifest, root, err := readBackupArchive(cmd.Context(), source)
		if err != nil {
			return err
		}
		defer func() { resultErr = errors.Join(resultErr, root.Close()) }()
		if manifest.Driver == "postgres" {
			return errors.New("expected a SQLite archive")
		}
		bytes, err := openBackupBytes(cmd.Context(), cfg.Media)
		if err != nil {
			return err
		}
		defer func() { resultErr = errors.Join(resultErr, bytes.Close()) }()
		if err = restoreSQLiteArchive(cmd.Context(), root, manifest, bytes, cfg.Database.Path); err != nil {
			return err
		}
		fmt.Fprintln(cmd.OutOrStdout(), "SQLite and actual objects restored and SHA-256 checked. Supply the original encryption keys through the separate secured channel before starting workers; no key is contained in this archive.")
		return nil
	}}
	options.AddFlags(command)
	command.Flags().StringVar(&source, "source", "", "Completed recovery archive directory")
	if err := command.MarkFlagRequired("source"); err != nil {
		panic(err)
	}
	return command
}

// restoreSQLiteArchive publishes the database only after all byte generations are restored; no existing environment is overwritten.
// restoreSQLiteArchive 仅在全部字节代次恢复后发布数据库；绝不覆盖既有环境，失败回收本次写入而非任意历史对象。
func restoreSQLiteArchive(ctx context.Context, root *os.Root, manifest backupManifest, bytes recoveryBytes, databasePath string) (resultErr error) {
	for _, path := range []string{databasePath, databasePath + "-wal", databasePath + "-shm"} {
		if _, err := os.Lstat(path); !errors.Is(err, os.ErrNotExist) {
			if err != nil {
				return err
			}
			return errors.New("restore requires an absent database and WAL/SHM files")
		}
	}
	empty, err := bytes.Empty(ctx)
	if err != nil {
		return err
	}
	if !empty {
		return errors.New("restore requires a truly empty byte backend")
	}
	written := []string{}
	published := false
	committed := false
	defer func() {
		if committed {
			return
		}
		if published {
			resultErr = errors.Join(resultErr, os.Remove(databasePath))
		}
		cleanup, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		for _, key := range written {
			resultErr = errors.Join(resultErr, bytes.Delete(cleanup, key))
		}
	}()
	target, err := os.CreateTemp(filepath.Dir(databasePath), ".restore-database-*")
	if err != nil {
		return err
	}
	temporary := target.Name()
	defer func() { resultErr = errors.Join(resultErr, os.Remove(temporary)) }()
	snapshot, err := root.Open("database.sqlite")
	if err != nil {
		_ = target.Close()
		return err
	}
	copyErr := copyVerifiedArchiveFile(ctx, target, snapshot, manifest.Database)
	err = errors.Join(copyErr, snapshot.Close(), target.Sync(), target.Close())
	if err != nil {
		return err
	}
	if err = verifyRestoredInventory(ctx, temporary, manifest); err != nil {
		return err
	}
	if err = restoreObjects(ctx, root, manifest, bytes, &written); err != nil {
		return err
	}
	// A same-filesystem hard link publishes atomically and fails if another file exists; Rename could overwrite it.
	// 同文件系统硬链接原子发布且遇到既有文件必失败；普通 Rename 可能覆盖既有目标。
	if err = ctx.Err(); err != nil {
		return err
	}
	if err = os.Link(temporary, databasePath); err != nil {
		return err
	}
	published = true
	if err = syncBackupDirectory(filepath.Dir(databasePath)); err != nil {
		return err
	}
	committed = true
	return nil
}
