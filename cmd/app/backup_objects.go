package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/HappyLadySauceM/inkyla/cmd/app/assembly"
	media "github.com/HappyLadySauceM/inkyla/internal/media/application"
	mediacontracts "github.com/HappyLadySauceM/inkyla/internal/media/contracts"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"io"
	"os"
	"path/filepath"
)

type recoveryBytes interface {
	media.BlobStore
	Empty(context.Context) (bool, error)
}

func openBackupBytes(ctx context.Context, cfg config.MediaConfig) (recoveryBytes, error) {
	return assembly.OpenMediaRecoveryBytes(ctx, cfg)
}

type backupContextReader struct {
	context context.Context
	reader  io.Reader
}

func (r backupContextReader) Read(p []byte) (int, error) {
	if err := r.context.Err(); err != nil {
		return 0, err
	}
	return r.reader.Read(p)
}

func digestArchiveFile(ctx context.Context, path string) (out archiveFile, err error) {
	file, err := os.Open(path)
	if err != nil {
		return out, err
	}
	defer func() { err = errors.Join(err, file.Close()) }()
	hash := sha256.New()
	out.Size, err = io.Copy(hash, backupContextReader{ctx, file})
	out.Digest = hex.EncodeToString(hash.Sum(nil))
	return
}

func copyArchiveObject(ctx context.Context, bytes media.BlobStore, destination string, object mediacontracts.BackupObject) (resultErr error) {
	if !archiveObjectKey.MatchString(object.Key) || object.Size < 0 || object.Size > 1<<30 || len(object.Digest) != 64 {
		return errors.New("invalid byte generation in backup inventory")
	}
	source, err := bytes.Open(ctx, object.Key)
	if err != nil {
		return fmt.Errorf("required backup object unavailable: %w", err)
	}
	defer func() { resultErr = errors.Join(resultErr, source.Close()) }()
	target, err := os.OpenFile(filepath.Join(destination, "objects", object.Key), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer func() { resultErr = errors.Join(resultErr, target.Close()) }()
	hash := sha256.New()
	size, err := io.Copy(io.MultiWriter(target, hash), io.LimitReader(backupContextReader{ctx, source}, object.Size+1))
	if err != nil {
		return err
	}
	if size != object.Size || hex.EncodeToString(hash.Sum(nil)) != object.Digest {
		return errors.New("backup object size or SHA-256 mismatch")
	}
	return target.Sync()
}
