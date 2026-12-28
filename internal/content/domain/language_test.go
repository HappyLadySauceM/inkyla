package domain

import (
	"encoding/json"
	"os"
	"slices"
	"testing"
)

func TestOfficialLanguages(t *testing.T) {
	data, err := os.ReadFile("../../../web/src/lib/i18n/locales.json")
	if err != nil {
		t.Fatal(err)
	}
	var names map[Locale]string
	if err = json.Unmarshal(data, &names); err != nil {
		t.Fatal(err)
	}
	if len(names) != 10 || len(SupportedLocales()) != 10 {
		t.Fatal("language count")
	}
	for _, code := range SupportedLocales() {
		if names[code] == "" {
			t.Errorf("missing display name for %q", code)
		}
		site, err := NewSiteLanguages(code, nil, "")
		if err != nil || site.Default() != code || !slices.Equal(site.Enabled(), []Locale{code}) || site.Missing() != PreferTranslations {
			t.Fatalf("new site: %s", code)
		}
	}
	for _, enabled := range [][]Locale{{}, {"fr"}, {"en", "en"}, {"en", "zh"}, {"en", "es-ES"}} {
		if _, err := NewSiteLanguages("en", enabled, ""); err != ErrInvalid {
			t.Errorf("accepted %v", enabled)
		}
	}
	if _, err := NewSiteLanguages("en", nil, "unknown"); err != ErrInvalid {
		t.Fatal("accepted unknown strategy")
	}
	enabled := []Locale{"fr", "en"}
	site, err := NewSiteLanguages("en", enabled, "")
	if err != nil {
		t.Fatal(err)
	}
	enabled[1] = "ru"
	site.Enabled()[0] = "ja"
	if !slices.Equal(site.Enabled(), []Locale{"fr", "en"}) {
		t.Fatal("mutable site configuration")
	}
}

func TestTranslationVisibility(t *testing.T) {
	for _, tc := range []struct {
		policy                    MissingTranslation
		listing, expanded, detail int
	}{
		{PreferTranslations, 12, 100, 100}, {IncludeOriginals, 100, 100, 100}, {SeparateLanguages, 12, 12, 12},
	} {
		t.Run(string(tc.policy), func(t *testing.T) {
			site, err := NewSiteLanguages("en", []Locale{"en", "zh-CN"}, tc.policy)
			if err != nil {
				t.Fatal(err)
			}
			for surface, want := range map[ReadingSurface]int{Listing: tc.listing, ExpandedListing: tc.expanded, Detail: tc.detail, LocalizedFeed: 12, LanguageIndex: 12} {
				got := 0
				for n := 0; n < 100; n++ {
					public := map[Locale]int64{"zh-CN": 3}
					if n < 12 {
						public["en"] = 2
					}
					v, err := site.Resolve(surface, "en", "zh-CN", public)
					if err == ErrNotFound {
						continue
					}
					if err != nil {
						t.Fatal(err)
					}
					if n < 12 && v != (PublishedVersion{"en", 2}) || n >= 12 && v != (PublishedVersion{"zh-CN", 3}) {
						t.Fatalf("wrong revision %+v", v)
					}
					got++
				}
				if got != want {
					t.Fatalf("surface %d: got %d, want %d", surface, got, want)
				}
			}
		})
	}
}

func TestWithdrawnOriginalAndDisabledLocale(t *testing.T) {
	site, err := NewSiteLanguages("en", []Locale{"en", "zh-CN"}, IncludeOriginals)
	if err != nil {
		t.Fatal(err)
	}
	for _, surface := range []ReadingSurface{Detail, Listing, ExpandedListing, LocalizedFeed, LanguageIndex} {
		for _, code := range []Locale{"en", "zh-CN"} {
			if _, err := site.Resolve(surface, code, "zh-CN", map[Locale]int64{"en": 2}); err != ErrNotFound {
				t.Fatal("withdrawn source leaked")
			}
		}
		if _, err := site.Resolve(surface, "fr", "zh-CN", map[Locale]int64{"zh-CN": 3, "fr": 1}); err != ErrNotFound {
			t.Fatal("disabled language leaked")
		}
	}
	if _, err := site.Resolve(Detail, "en", "fr", map[Locale]int64{"fr": 1}); err != ErrNotFound {
		t.Fatal("disabled fallback leaked")
	}
}
