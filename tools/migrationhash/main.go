// Command migrationhash checks both catalogs. Only an explicit -write updates reviewed sums.
// 命令 migrationhash 核对两套迁移目录，仅显式传入 -write 才更新清单。
package main

import (
	"flag"
	"github.com/HappyLadySauceM/inkyla/sql/catalog"
	"log"
	"os"
)

func main() {
	write := flag.Bool("write", false, "replace the reviewed checksums after SQL review")
	flag.Parse()
	for _, dir := range []string{"sql/sqlite", "sql/migrations"} {
		files, err := catalog.Read(os.DirFS(dir), dir == "sql/sqlite")
		if err != nil {
			log.Fatal(err)
		}
		sum, err := catalog.Sum(files)
		if err != nil {
			log.Fatal(err)
		}
		name := dir + "/atlas.sum"
		if *write {
			err = os.WriteFile(name, sum, 0644)
		} else {
			var want []byte
			if want, err = os.ReadFile(name); err == nil {
				err = catalog.Verify(files, want)
			}
		}
		if err != nil {
			log.Fatalf("%s: %v", name, err)
		}
		log.Printf("%s: %d migrations", dir, len(files))
	}
}
