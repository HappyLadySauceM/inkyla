package assembly_test

import (
	"errors"
	"fmt"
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
			stored, e := s.Translation(ctx, o, key, 0)
			must(e)
			if first.FirstPublishedAt == nil || stored.FirstPublishedAt == nil || !first.FirstPublishedAt.Equal(*stored.FirstPublishedAt) {
				t.Fatalf("first publication time: returned %v, stored %v", first.FirstPublishedAt, stored.FirstPublishedAt)
			}
			detail("translated", "en")
			list("original", false, true, 0)
			list("translated", true, false, 1)
			cmd.ID = a.ID
			cmd.ExpectedRevision = 1
			cmd.Body = "secret draft"
			draft, e := s.Revise(ctx, cmd)
			must(e)
			source, e := s.ReadTranslationSource(ctx, o, key)
			must(e)
			if source.Body != "original" || !source.Target.Manual || source.Revision != 1 || !source.Pending {
				t.Fatal(source)
			}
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
			if next.FirstPublishedAt == nil || !first.FirstPublishedAt.Equal(*next.FirstPublishedAt) {
				t.Fatalf("RSS date moved from %v to %v", first.FirstPublishedAt, next.FirstPublishedAt)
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
			must(s.AcknowledgePublication(ctx, o, source.Publication))
			pending, e := s.PendingPublications(ctx, o, 0)
			must(e)
			if len(pending) != 1 || pending[0].Generation == source.Generation {
				t.Fatal(pending)
			}
			k := content.TranslationKey{Kind: "article", ID: a.ID, Locale: "ja"}
			imported := content.TranslationChange{TranslationKey: k, SourceRevision: 2, TranslationText: content.TranslationText{Title: "記事", Body: "公開"}}
			if _, e = s.PublishTranslation(ctx, o, imported, source.Generation); !errors.Is(e, content.ErrConflict) {
				t.Fatal(e)
			}
			empty, e := s.Translation(ctx, o, k, 0)
			must(e)
			if empty.Version != 0 {
				t.Fatal("partial draft", empty)
			}
			result, e := s.PublishTranslation(ctx, o, imported, pending[0].Generation)
			must(e)
			if result.Manual || result.PublishedRevision != 1 || result.Version != 2 {
				t.Fatal(result)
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

func TestLanguageSelectionBeforePagination(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			f := organizationFixture(t, driver)
			org, actor := organizationOwner(t, f)
			s := content.New(assembly.NewContentWork(f.db), contentinfra.NewStore(f.db))
			owner := content.PageOwner{Org: org, Actor: actor}
			ctx := f.ctx
			must := func(err error) {
				t.Helper()
				if err != nil {
					t.Fatal(err)
				}
			}
			settings, err := s.Languages(ctx)
			must(err)
			settings.Enabled = []string{"zh-CN", "en"}
			must(s.SaveLanguages(ctx, owner, settings))
			for i := range 100 {
				slug := fmt.Sprintf("entry-%03d", i)
				post, err := s.Create(ctx, content.ArticleCommand{ActorID: actor, OrganizationID: org, Title: slug, Slug: slug, Body: "中文原文", Visibility: "private"})
				must(err)
				must(s.Publish(ctx, content.PublishCommand{ActorID: actor, OrganizationID: org, ID: post.ID, ExpectedRevision: 1}))
				if i >= 12 {
					continue
				}
				c := content.TranslationChange{TranslationKey: content.TranslationKey{Kind: "article", ID: post.ID, Locale: "en"}, Action: "save", SourceRevision: 1, TranslationText: content.TranslationText{Title: "Москва École", Body: "東京 서울 100%_!*[?] Σσς"}}
				draft, err := s.ChangeTranslation(ctx, owner, c)
				must(err)
				c.Action = "publish"
				c.Revision = draft.Revision
				c.Version = draft.Version
				_, err = s.ChangeTranslation(ctx, owner, c)
				must(err)
			}
			count := func(search string, expanded, feed bool, want, translated int) {
				t.Helper()
				ids := map[string]bool{}
				n := 0
				for offset := 0; offset <= 100; offset += 7 {
					rows, err := s.Browse(ctx, content.ArticleQuery{Locale: "en", Limit: 7, Offset: offset, Compact: true, Expanded: expanded, Feed: feed, Search: search}, false, "")
					must(err)
					for _, v := range rows {
						if ids[v.ID] {
							t.Fatal("duplicate", v.ID)
						}
						ids[v.ID] = true
						if v.ResolvedLocale == "en" {
							n++
						}
					}
					if len(rows) < 7 {
						break
					}
				}
				if len(ids) != want || n != translated {
					t.Errorf("policy=%s search=%q expanded=%v feed=%v got %d/%d want %d/%d", settings.Missing, search, expanded, feed, len(ids), n, want, translated)
				}
			}
			count("", false, false, 12, 12)
			count("", true, false, 100, 12)
			count("中文原文", true, false, 88, 0)
			for _, query := range []string{"москва", "ÉCOLE", "école", "東京", "서울", "100%_!*[?]", "ςσΣ"} {
				count(query, false, false, 12, 12)
			}
			count("100%_!x", false, false, 0, 0)
			for _, mode := range []string{"include", "separate"} {
				settings.Missing = mode
				settings.Version++
				must(s.SaveLanguages(ctx, owner, settings))
				want := 12
				if mode == "include" {
					want = 100
				}
				count("", false, false, want, 12)
				count("", true, false, want, 12)
				count("", true, true, 12, 12)
			}
		})
	}
}
