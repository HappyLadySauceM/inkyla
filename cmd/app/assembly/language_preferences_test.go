package assembly_test

import (
	identity "github.com/HappyLadySauceM/inkyla/internal/identity/infrastructure"
	"testing"
)

func TestAccountLanguagesAreIndependent(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			f := organizationFixture(t, driver)
			_, owner := organizationOwner(t, f)
			another := string(f.account(t, "other-locale@example.com").Snapshot().ID)
			store := identity.NewStore(f.db, nil)
			if err := store.SetLanguage(f.ctx, owner, "reading", "ja"); err != nil {
				t.Fatal(err)
			}
			if err := store.SetLanguage(f.ctx, owner, "admin", "de"); err != nil {
				t.Fatal(err)
			}
			got, err := store.Languages(f.ctx, owner)
			if err != nil || got.Reading != "ja" || got.Admin != "de" {
				t.Fatal(got, err)
			}
			other, err := store.Languages(f.ctx, another)
			if err != nil || other.Reading != "" || other.Admin != "" {
				t.Fatal(other, err)
			}
			if err = store.SetLanguage(f.ctx, owner, "reading", ""); err != nil {
				t.Fatal(err)
			}
			got, err = store.Languages(f.ctx, owner)
			if err != nil || got.Reading != "" || got.Admin != "de" {
				t.Fatal(got, err)
			}
		})
	}
}
