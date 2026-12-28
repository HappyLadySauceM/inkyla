package assembly_test

import (
	"errors"
	"slices"
	"testing"

	"github.com/HappyLadySauceM/inkyla/cmd/app/assembly"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	contentinfra "github.com/HappyLadySauceM/inkyla/internal/content/infrastructure"
)

func TestLocalizedPublicVersions(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			f := organizationFixture(t, driver)
			org, actor := organizationOwner(t, f)
			s := content.New(assembly.NewContentWork(f.db), contentinfra.NewStore(f.db))
			o := content.PageOwner{Org: org, Actor: actor}
			ctx := f.ctx
			must := func(e error) {
				t.Helper()
				if e != nil {
					t.Fatal(e)
				}
			}
			l, e := s.Languages(ctx)
			must(e)
			if l.Primary != "zh-CN" || len(l.Enabled) != 1 {
				t.Fatal(l)
			}
			cmd := content.ArticleCommand{ActorID: actor, OrganizationID: org, Title: "原文", Slug: "first", Body: "original", Visibility: "private"}
			a, e := s.Create(ctx, cmd)
			must(e)
			publish := content.PublishCommand{ActorID: actor, OrganizationID: org, ID: a.ID, ExpectedRevision: 1}
			must(s.Publish(ctx, publish))
			l.Primary = "en"
			l.Enabled = []string{"zh-CN", "en", "ja"}
			must(s.SaveLanguages(ctx, o, l))
			if e = s.SaveLanguages(ctx, o, l); !errors.Is(e, content.ErrConflict) {
				t.Fatal("stale settings", e)
			}
			detail := func(want, lang string) {
				t.Helper()
				v, e := s.LocalizedArticle(ctx, "first", "en")
				must(e)
				if v.SourceLocale != "zh-CN" || v.RequestedLocale != "en" || v.ResolvedLocale != lang || v.Body != want || slices.Contains(v.AvailableLocales, "en") != (lang == "en") {
					t.Fatal(v)
				}
			}
			list := func(search string, feed, expanded bool, n int) {
				t.Helper()
				v, e := s.Browse(ctx, content.ArticleQuery{Limit: 10, Locale: "en", Compact: true, Search: search, Feed: feed, Expanded: expanded}, false, "")
				must(e)
				if len(v) != n {
					t.Fatalf("query %s feed=%v expanded=%v: %v", search, feed, expanded, v)
				}
			}
			detail("original", "zh-CN")
			list("", false, false, 0)
			list("", true, true, 0)
			list("", false, true, 1)
			key := content.TranslationKey{Kind: "article", ID: a.ID, Locale: "en"}
			c := content.TranslationChange{TranslationKey: key, SourceRevision: 1, Action: "save", TranslationText: content.TranslationText{Title: "First", Body: "translated", SEODescription: "SEO"}}
			change := func(action string) content.TranslationView {
				t.Helper()
				c.Action = action
				v, e := s.ChangeTranslation(ctx, o, c)
				must(e)
				c.Revision, c.Version = v.Revision, v.Version
				return v
			}
			stale := c
			change("save")
			if _, e = s.ChangeTranslation(ctx, o, stale); !errors.Is(e, content.ErrConflict) {
				t.Fatal("stale edit", e)
			}
			detail("original", "zh-CN")
			first := change("publish")
			detail("translated", "en")
			list("original", false, true, 0)
			list("translated", true, false, 1)
			cmd.ID = a.ID
			cmd.ExpectedRevision = 1
			cmd.Body = "secret draft"
			draft, e := s.Revise(ctx, cmd)
			must(e)
			c.Body = "private revision"
			change("save")
			detail("translated", "en")
			list("private", false, false, 0)
			old, e := s.Translation(ctx, o, key, 1)
			must(e)
			if old.Body != "translated" || old.SourceRevision != 1 {
				t.Fatal(old)
			}
			change("unpublish")
			detail("original", "zh-CN")
			next := change("publish")
			if !first.FirstPublishedAt.Equal(*next.FirstPublishedAt) {
				t.Fatal("RSS date moved")
			}
			publish.ExpectedVersion = draft.Version
			must(s.Unpublish(ctx, publish))
			if _, e = s.LocalizedArticle(ctx, "first", "en"); !errors.Is(e, content.ErrNotFound) {
				t.Fatal("source withdrawn", e)
			}
			publish.ExpectedRevision = 2
			publish.ExpectedVersion = 0
			must(s.Publish(ctx, publish))
			detail("secret draft", "zh-CN")
			list("", true, false, 0)
			if _, e = s.ChangeTranslation(ctx, o, c); !errors.Is(e, content.ErrConflict) {
				t.Fatal("stale republish", e)
			}
			l.Version++
			l.Missing = "separate"
			must(s.SaveLanguages(ctx, o, l))
			if _, e = s.LocalizedArticle(ctx, "first", "en"); !errors.Is(e, content.ErrNotFound) {
				t.Fatal("strict language", e)
			}
			page := content.PageInput{Title: "About", Slug: "about", Layout: "site", Format: "markdown", Source: "About me"}
			p, e := s.ChangePage(ctx, o, "create", content.PageChange{}, page)
			must(e)
			pc := content.PageChange{ID: p.ID, Revision: p.Revision, Version: p.Version}
			p, e = s.ChangePage(ctx, o, "publish", pc, page)
			must(e)
			c = content.TranslationChange{TranslationKey: content.TranslationKey{Kind: "page", ID: p.ID, Locale: "ja"}, SourceRevision: 1, TranslationText: content.TranslationText{Title: "紹介", Body: "自己紹介"}}
			change("save")
			change("publish")
			rows, e := s.LocalizedPages(ctx, "about", "ja")
			must(e)
			if len(rows) != 1 || rows[0].SourceLocale != "en" || rows[0].Source != "自己紹介" {
				t.Fatal(rows)
			}
			pc.Version = p.Version
			_, e = s.ChangePage(ctx, o, "unpublish", pc, page)
			must(e)
			if _, e = s.LocalizedPages(ctx, "about", "ja"); !errors.Is(e, content.ErrNotFound) {
				t.Fatal(e)
			}
		})
	}
}
