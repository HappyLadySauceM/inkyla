package router

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/HappyLadySauceM/inkyla/cmd/app/middleware"
	appoptions "github.com/HappyLadySauceM/inkyla/cmd/app/options"
	"github.com/HappyLadySauceM/inkyla/cmd/app/svc"
	v1 "github.com/HappyLadySauceM/inkyla/cmd/app/types/api/v1"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	identity "github.com/HappyLadySauceM/inkyla/internal/identity/application"
)

type pageTestSite struct {
	service *svc.ServiceContext
	owner   content.PageOwner
	request func(string, string, any, int) v1.PageResponse
	draft   func(string, string, string, string, int) v1.PageResponse
	apply   func(v1.PageResponse, string, int64, int) v1.PageResponse
}

func newPageTestSite(t *testing.T) pageTestSite {
	t.Helper()
	ctx := t.Context()
	cfg := appoptions.NewOptions().RuntimeConfig()
	cfg.Database.Path = filepath.Join(t.TempDir(), "pages.db")
	cfg.Media.LocalRoot = filepath.Join(t.TempDir(), "media")
	s, err := svc.NewServiceContext(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	owner, err := s.Identity.InitializeOwner(ctx, identity.InitializeCommand{Username: "Owner", Email: "owner@example.com", Password: "Long!LocalOwner97", DisplayName: "Owner", OrganizationName: "Blog"})
	if err != nil {
		t.Fatal(err)
	}
	auth, err := s.Identity.Login(ctx, identity.LoginCommand{Identifier: "owner@example.com", Password: "Long!LocalOwner97"})
	if err != nil {
		t.Fatal(err)
	}
	routes, err := New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), s)
	if err != nil {
		t.Fatal(err)
	}
	actor := content.PageOwner{Actor: owner.UserID, Org: owner.OrganizationID}
	const base = "/api/v1/admin/pages"
	request := func(method, path string, in any, status int) v1.PageResponse {
		t.Helper()
		payload, e := json.Marshal(in)
		if e != nil {
			t.Fatal(e)
		}
		req := httptest.NewRequest(method, path, bytes.NewReader(payload))
		req.Header.Set("Origin", cfg.Identity.WebBaseURL)
		req.Header.Set("X-CSRF-Token", auth.CSRFToken)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: auth.SessionToken})
		req.AddCookie(&http.Cookie{Name: middleware.CSRFCookie, Value: auth.CSRFToken})
		rec := httptest.NewRecorder()
		routes.Engine.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s got %d, want %d: %s", method, path, rec.Code, status, rec.Body)
		}
		var response struct{ Data v1.PageResponse }
		if status == 200 {
			if e = json.Unmarshal(rec.Body.Bytes(), &response); e != nil || response.Data.ID == "" {
				t.Fatalf("invalid page response: %v %s", e, rec.Body)
			}
		}
		return response.Data
	}
	draft := func(slug, format, layout, source string, status int) v1.PageResponse {
		t.Helper()
		return request("POST", base, v1.PageSaveRequest{PageFields: v1.PageFields{Title: slug, Slug: slug, Format: format, Layout: layout, Source: source}}, status)
	}
	apply := func(page v1.PageResponse, action string, generation int64, status int) v1.PageResponse {
		t.Helper()
		return request("POST", base+"/"+page.ID+"/"+action, v1.PageActionRequest{Version: page.Version, Revision: page.Revision, PublicArchiveGeneration: generation}, status)
	}

	return pageTestSite{s, actor, request, draft, apply}
}

func TestNativePagesWithoutExtension(t *testing.T) {
	site := newPageTestSite(t)
	site.service.Content.ExtendPage = nil
	site.service.Content.AllowFeature = func(string) bool { return true }
	const base = "/api/v1/admin/pages"
	request, draft, apply := site.request, site.draft, site.apply
	md := draft("notes", "markdown", "site", "plain", 200)
	md = apply(md, "publish", 0, 200)
	page := draft("demo", "html", "site", "<h1>Demo</h1>", 200)
	apply(page, "publish", 0, 200)
	for _, format := range []string{"html", "markdown"} {
		draft("independent", format, "standalone", "demo", 403)
		for _, layout := range []string{"site", "standalone"} {
			basic := draft("home-hero", format, layout, "demo", 200)
			basic = apply(basic, "publish", 0, 200)
			basic = apply(basic, "unpublish", 0, 200)
			basic = apply(basic, "restore", 0, 200)
			request("DELETE", base+"/"+basic.ID, v1.PageActionRequest{Version: basic.Version}, 200)
		}
	}
	draft("home-hero", "hero-link", "site", md.ID, 403)
	draft("demo-zip", "bundle", "site", "asset:"+md.ID, 403)
	draft("home-hero", "bundle", "standalone", "asset:"+md.ID, 403)
	ordinary := draft("another", "html", "site", "hello", 200)
	apply(ordinary, "publish", 1, 400)
	apply(ordinary, "publish", 0, 200)
}
