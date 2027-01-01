package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
)

func readBackupArchive(ctx context.Context, path string) (manifest backupManifest, root *os.Root, resultErr error) {
	root, resultErr = os.OpenRoot(path)
	if resultErr != nil {
		return
	}
	defer func() {
		if resultErr != nil {
			resultErr = errors.Join(resultErr, root.Close())
			root = nil
		}
	}()
	file, err := root.Open("manifest.json")
	if err != nil {
		resultErr = err
		return
	}
	data, err := io.ReadAll(io.LimitReader(backupContextReader{ctx, file}, maxManifestBytes+1))
	err = errors.Join(err, file.Close())
	if err != nil {
		resultErr = err
		return
	}
	if len(data) > maxManifestBytes {
		resultErr = errors.New("recovery manifest exceeds supported bound")
		return
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(&manifest); err != nil {
		resultErr = err
		return
	}
	if err = decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		resultErr = errors.New("recovery manifest contains trailing data")
		return
	}
	if (manifest.Driver != "" && manifest.Driver != "sqlite" && manifest.Driver != "postgres") || manifest.Version != archiveVersion || manifest.CreatedAt.IsZero() || !manifest.KeysProtectedSeparately || manifest.Database.Size <= 0 || manifest.Database.Size > 1<<40 || len(manifest.Objects) > maxArchiveObjects {
		resultErr = errors.New("unsupported or incomplete recovery manifest")
		return
	}
	if err = verifyArchiveFile(ctx, root, manifest.databaseFile(), manifest.Database); err != nil {
		resultErr = err
		return
	}
	previous := ""
	for _, object := range manifest.Objects {
		if !archiveObjectKey.MatchString(object.Key) || object.Key <= previous || object.Size < 0 || object.Size > 1<<30 || object.AssetID == "" || object.Generation < 1 {
			resultErr = errors.New("invalid or duplicate recovery byte generation")
			return
		}
		if err = verifyArchiveFile(ctx, root, "objects/"+object.Key, archiveFile{Size: object.Size, Digest: object.Digest}); err != nil {
			resultErr = err
			return
		}
		previous = object.Key
	}
	return
}

func verifyArchiveFile(ctx context.Context, root *os.Root, path string, expected archiveFile) (resultErr error) {
	digest, err := hex.DecodeString(expected.Digest)
	if err != nil || len(digest) != 32 {
		return errors.New("invalid recovery SHA-256")
	}
	file, err := root.Open(path)
	if err != nil {
		return err
	}
	defer func() { resultErr = errors.Join(resultErr, file.Close()) }()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() != expected.Size {
		return errors.New("recovery file size or type mismatch")
	}
	return copyVerifiedArchiveFile(ctx, io.Discard, file, expected)
}

func copyVerifiedArchiveFile(ctx context.Context, target io.Writer, source io.Reader, expected archiveFile) error {
	hash := sha256.New()
	count, err := io.Copy(io.MultiWriter(target, hash), io.LimitReader(backupContextReader{ctx, source}, expected.Size+1))
	if err != nil {
		return err
	}
	if count != expected.Size || hex.EncodeToString(hash.Sum(nil)) != expected.Digest {
		return errors.New("recovery file SHA-256 mismatch")
	}
	return nil
}

func restoreObjects(ctx context.Context, root *os.Root, manifest backupManifest, bytes recoveryBytes, written *[]string) error {
	for _, object := range manifest.Objects {
		source, err := root.Open("objects/" + object.Key)
		if err != nil {
			return err
		}
		*written = append(*written, object.Key)
		info, writeErr := bytes.Put(ctx, object.Key, "restored.bin", object.Size, source)
		err = errors.Join(writeErr, source.Close())
		if err != nil {
			return err
		}
		if info.Size != object.Size || info.Digest != object.Digest {
			return errors.New("restored object SHA-256 mismatch")
		}
	}
	return nil
}
