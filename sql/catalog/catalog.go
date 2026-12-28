// Package catalog pins the reviewed SQL in execution order using Atlas checksums.
// Package catalog 使用 Atlas 按执行顺序锁定审核过的 SQL。
package catalog

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"ariga.io/atlas/sql/migrate"
)

var namePattern = regexp.MustCompile(`^[0-9]{3,}_[a-z0-9][a-z0-9_-]*\.sql$`)

// Read resolves the global order across PostgreSQL domain directories and SQLite files.
// Read 将 PostgreSQL 各领域目录与 SQLite 各自的迁移按全局编号排序。
func Read(root fs.FS, sqlite bool) ([]migrate.File, error) {
	files := make(map[uint64]migrate.File)
	var order []uint64
	err := fs.WalkDir(root, ".", func(name string, e fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if e.IsDir() || !strings.EqualFold(path.Ext(name), ".sql") {
			return nil
		}
		base := path.Base(name)
		if !e.Type().IsRegular() || !namePattern.MatchString(base) || (sqlite && name != base) {
			return fmt.Errorf("invalid migration filename %q", name)
		}
		prefix, _, _ := strings.Cut(base, "_")
		n, err := strconv.ParseUint(prefix, 10, 64)
		if err != nil {
			return fmt.Errorf("invalid numeric migration version in %q: %w", name, err)
		}
		if prev := files[n]; prev != nil {
			return fmt.Errorf("duplicate migration number %d in %s and %s", n, prev.Name(), name)
		}
		data, err := fs.ReadFile(root, name)
		if err != nil {
			return err
		}
		if sqlite {
			data = bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
		}
		if len(bytes.TrimSpace(data)) == 0 {
			return fmt.Errorf("migration %s is empty", name)
		}
		files[n] = migrate.NewLocalFile(name, data)
		order = append(order, n)
		return nil
	})
	if err != nil {
		return nil, err
	}
	if len(order) == 0 {
		return nil, errors.New("migration directory is empty")
	}
	sort.Slice(order, func(i, j int) bool { return order[i] < order[j] })
	result := make([]migrate.File, 0, len(order))
	for _, n := range order {
		result = append(result, files[n])
	}
	return result, nil
}

// Sum rejects ignored files. Every SQL file in the bundle must be covered.
// Sum 禁止跳过任一 SQL 文件的校验。
func Sum(files []migrate.File) ([]byte, error) {
	sums, err := migrate.NewHashFile(files)
	if err != nil {
		return nil, err
	}
	if len(sums) != len(files) || len(files) == 0 {
		return nil, errors.New("incomplete Atlas migration checksums")
	}
	return sums.MarshalText()
}

// Verify binds the bytes about to be executed to the reviewed catalog in this build.
// Verify 将即将执行的内容与本次构建内嵌的迁移清单核对。
func Verify(files []migrate.File, want []byte) error {
	actual, err := Sum(files)
	if err != nil {
		return err
	}
	if !bytes.Equal(actual, want) {
		return errors.New("migration catalog differs from the reviewed atlas.sum")
	}
	return nil
}

// Prefix checks the whole migration ledger before executing any new statement.
// Prefix 在执行新增变更前检查迁移账本是否为无缺口的已知前缀。
func Prefix(names []string, applied map[string]string, checksums map[string]string) error {
	if len(applied) > len(names) {
		return errors.New("database has unknown migrations")
	}
	for _, name := range names[:len(applied)] {
		got, ok := applied[name]
		if !ok {
			return fmt.Errorf("missing or unknown migration before %s", name)
		}
		if got != checksums[name] {
			return fmt.Errorf("migration %s has changed after being applied", name)
		}
	}
	return nil
}
