package assembly_test

import (
	"errors"
	"github.com/HappyLadySauceM/inkyla/cmd/app/assembly"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	contentinfra "github.com/HappyLadySauceM/inkyla/internal/content/infrastructure"
	"testing"
)

func TestTranslationLabels(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			f := organizationFixture(t, driver)
			ctx := f.ctx
			org, actor := organizationOwner(t, f)
			o := content.PageOwner{Org: org, Actor: actor}
			s := content.New(assembly.NewContentWork(f.db), contentinfra.NewStore(f.db))
			must := func(e error) {
				t.Helper()
				if e != nil {
					t.Fatal(e)
				}
			}
			l, e := s.Languages(ctx)
			must(e)
			l.Enabled = []string{"zh-CN", "en"}
			must(s.SaveLanguages(ctx, o, l))
			site := content.Site{Version: 1, Title: "站点", Description: "介绍", Navigation: []content.FooterLink{{Label: "首条", URL: "/", Group: "内容"}, {Label: "第二条", URL: "/archives", Group: "内容"}, {Label: "secret", URL: "/secret", Hidden: true}}}
			must(s.SaveSite(ctx, actor, org, site))
			site, e = s.Site(ctx)
			must(e)
			id := site.Navigation[0].ID
			if id == "" || site.Navigation[1].GroupID != site.Navigation[0].GroupID {
				t.Fatal(site.Navigation)
			}
			publish := func(kind, id, title string) {
				t.Helper()
				k := content.TranslationKey{Kind: kind, ID: id, Locale: "en"}
				src, err := s.ReadTranslationSource(ctx, o, k)
				must(err)
				c := content.TranslationChange{TranslationKey: k, TranslationText: content.TranslationText{Title: title}, Action: "save", SourceRevision: src.Revision}
				draft, err := s.ChangeTranslation(ctx, o, c)
				must(err)
				c.Revision, c.Version, c.Action = draft.Revision, draft.Version, "publish"
				_, err = s.ChangeTranslation(ctx, o, c)
				must(err)
			}
			publish("site", "title", "Blog")
			publish("navigation", id, "First")
			publish("navigation", site.Navigation[0].GroupID, "Menu")
			site.Navigation[0], site.Navigation[1] = site.Navigation[1], site.Navigation[0]
			site.Navigation[1].URL = "/links"
			must(s.SaveSite(ctx, actor, org, site))
			en, e := s.LocalizedSite(ctx, "en")
			must(e)
			if en.Title != "Blog" || en.Navigation[1].Label != "First" || en.Navigation[1].URL != "/links" || en.Navigation[0].Group != "Menu" || en.Navigation[1].Group != "Menu" {
				t.Fatal(en.Navigation, en.Title)
			}
			rows, e := s.Labels(ctx, o)
			must(e)
			for _, v := range rows {
				if v.Title == "secret" || v.ResourceID == id && v.Revision != 1 {
					t.Fatal(v)
				}
			}
			term := content.Term{Kind: "tags", Slug: "code", Name: "编程"}
			must(s.SaveTerm(ctx, term, content.CreateTerm))
			k := content.TranslationKey{Kind: "tags", ID: "code", Locale: "en"}
			a, e := s.Create(ctx, content.ArticleCommand{OrganizationID: org, ActorID: actor, Title: "文章", Slug: "labels", Body: "内容", Tags: []string{"code"}, Visibility: "private"})
			must(e)
			if _, e = s.ReadTranslationSource(ctx, o, k); !errors.Is(e, content.ErrNotFound) {
				t.Fatal("private term", e)
			}
			cmd := content.PublishCommand{OrganizationID: org, ActorID: actor, ID: a.ID, ExpectedRevision: 1}
			must(s.Publish(ctx, cmd))
			publish("tags", "code", "Programming")
			old, e := s.ReadTranslationSource(ctx, o, k)
			must(e)
			term.Name = "开发"
			must(s.SaveTerm(ctx, term, content.UpdateTerm))
			next, e := s.ReadTranslationSource(ctx, o, k)
			must(e)
			if next.Title != "开发" || next.Generation <= old.Generation {
				t.Fatal(next)
			}
			translated, e := s.LocalizedTerms(ctx, "en")
			must(e)
			found := false
			for _, v := range translated {
				if v.Slug == "code" && v.Name == "Programming" {
					found = true
				}
			}
			if !found {
				t.Fatal(translated)
			}
			cmd.ExpectedVersion = 2
			must(s.Unpublish(ctx, cmd))
			if _, e = s.ReadTranslationSource(ctx, o, k); !errors.Is(e, content.ErrNotFound) {
				t.Fatal("withdrawn term", e)
			}
			translated, e = s.LocalizedTerms(ctx, "en")
			must(e)
			for _, v := range translated {
				if v.Slug == "code" && v.Name != "开发" {
					t.Fatal(v)
				}
			}
		})
	}
}
