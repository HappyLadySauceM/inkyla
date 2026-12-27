package catalog

import (
	"ariga.io/atlas/sql/migrate"
	"testing"
	"testing/fstest"
)

func TestAtlasCatalog(t *testing.T) {
	root := fstest.MapFS{
		"agent/012_example.sql": {Data: []byte("SELECT 12;")},
		"sites/001_example.sql": {Data: []byte("SELECT 1;")},
	}
	files, err := Read(root, false)
	if err != nil || len(files) != 2 || files[0].Name() != "sites/001_example.sql" {
		t.Fatal("execution order", err)
	}
	pinned, err := Sum(files)
	if err != nil {
		t.Fatal(err)
	}
	if err = Verify(files, pinned); err != nil {
		t.Fatal(err)
	}
	for _, replacement := range []string{"SELECT 2;", "-- atlas:sum ignore\nSELECT 12;"} {
		root["agent/012_example.sql"].Data = []byte(replacement)
		changed, err := Read(root, false)
		if err != nil {
			t.Fatal(err)
		}
		if Verify(changed, pinned) == nil {
			t.Fatal("changed SQL passed")
		}
	}
	if _, err = Sum(mustRead(t, root)); err == nil {
		t.Fatal("sum ignore bypassed coverage")
	}
	delete(root, "agent/012_example.sql")
	if Verify(mustRead(t, root), pinned) == nil {
		t.Fatal("missing file passed")
	}
}

func mustRead(t *testing.T, root fstest.MapFS) []migrate.File {
	t.Helper()
	files, err := Read(root, false)
	if err != nil {
		t.Fatal(err)
	}
	return files
}
