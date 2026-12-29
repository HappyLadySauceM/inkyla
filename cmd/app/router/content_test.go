package router

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/HappyLadySauceM/inkyla/cmd/app/middleware"
	appoptions "github.com/HappyLadySauceM/inkyla/cmd/app/options"
	"github.com/HappyLadySauceM/inkyla/cmd/app/svc"
	ai "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	identity "github.com/HappyLadySauceM/inkyla/internal/identity/application"
)

func TestContentOwnerAndVersionHTTPContracts(t *testing.T) {
	cfg := appoptions.NewOptions().RuntimeConfig()
	cfg.Database.Path = filepath.Join(t.TempDir(), "core.db")
	service, err := svc.NewServiceContext(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer service.Close()
	owner, err := service.Identity.InitializeOwner(context.Background(), identity.InitializeCommand{Username: "Owner", Email: "owner@example.com", Password: "Long!LocalOwner97", DisplayName: "Owner", OrganizationName: "Blog"})
	if err != nil {
		t.Fatal(err)
	}
	auth, err := service.Identity.Login(context.Background(), identity.LoginCommand{Identifier: "owner@example.com", Password: "Long!LocalOwner97"})
	if err != nil {
		t.Fatal(err)
	}
	routes, err := New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), service)
	if err != nil {
		t.Fatal(err)
	}
	post, err := service.Content.Create(context.Background(), content.ArticleCommand{ActorID: owner.UserID, OrganizationID: owner.OrganizationID, Title: "HTTP", Slug: "http", Visibility: "private"})
	if err != nil {
		t.Fatal(err)
	}
	base := "/api/v1/admin/articles/" + post.ID
	call := func(method, path, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Origin", cfg.Identity.WebBaseURL)
		req.Header.Set("X-CSRF-Token", auth.CSRFToken)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: auth.SessionToken})
		req.AddCookie(&http.Cookie{Name: middleware.CSRFCookie, Value: auth.CSRFToken})
		response := httptest.NewRecorder()
		routes.Engine.ServeHTTP(response, req)
		return response
	}
	t.Run("term actions", func(t *testing.T) {
		const path = "/api/v1/admin/terms/tags/notes"
		for _, step := range []struct{ method, body string }{
			{"POST", `{"name":"Notes"}`},
			{"PATCH", `{"name":"Edited","priority":1}`},
		} {
			if rec := call(step.method, path, step.body); rec.Code != 200 {
				t.Fatal(step.method, rec.Code, rec.Body)
			}
		}
		rec := call("GET", "/api/v1/blog/terms", "")
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"slug":"notes"`) || !strings.Contains(rec.Body.String(), `"name":"Edited"`) {
			t.Fatal(rec.Code, rec.Body)
		}
		if rec = call("DELETE", path, ""); rec.Code != 200 {
			t.Fatal(rec.Code, rec.Body)
		}
		if rec = call("GET", "/api/v1/blog/terms", ""); rec.Code != 200 || strings.Contains(rec.Body.String(), `"slug":"notes"`) {
			t.Fatal(rec.Code, rec.Body)
		}
	})
	t.Run("comment contract", func(t *testing.T) {
		article, err := service.Content.Create(context.Background(), content.ArticleCommand{ActorID: owner.UserID, OrganizationID: owner.OrganizationID, Title: "Discussion", Slug: "discussion", Visibility: "private"})
		if err != nil {
			t.Fatal(err)
		}
		if rec := call("POST", "/api/v1/admin/articles/"+article.ID+"/publish", `{"expected_revision":1}`); rec.Code != 200 {
			t.Fatal(rec.Code, rec.Body)
		}
		const path = "/api/v1/blog/articles/discussion/comments"
		if rec := call("POST", path, `{"nickname":"other","body":"hello"}`); rec.Code != 200 {
			t.Fatal(rec.Code, rec.Body)
		}
		rec := call("GET", "/api/v1/admin/comments?page=1&status=pending", "")
		var page struct {
			Data struct {
				Rows  []map[string]any `json:"rows"`
				Total int              `json:"total"`
			}
		}
		if err = json.Unmarshal(rec.Body.Bytes(), &page); err != nil || rec.Code != 200 || page.Data.Total != 1 || len(page.Data.Rows) != 1 {
			t.Fatal(err, rec.Body)
		}
		row := page.Data.Rows[0]
		id, ok := row["id"].(string)
		if !ok || row["nickname"] != "Owner" || row["body"] != "hello" || row["title"] != "Discussion" || row["status"] != "pending" {
			t.Fatal(row)
		}
		if rec = call("PATCH", "/api/v1/admin/comments/"+id, `{"status":"approved","reply":"thanks"}`); rec.Code != 200 {
			t.Fatal(rec.Code, rec.Body)
		}
		rec = call("GET", path, "")
		var public struct{ Data []map[string]any }
		if err = json.Unmarshal(rec.Body.Bytes(), &public); err != nil || rec.Code != 200 || len(public.Data) != 1 || public.Data[0]["reply"] != "thanks" || public.Data[0]["status"] != "approved" || strings.Contains(rec.Body.String(), owner.UserID) {
			t.Fatal(err, rec.Body)
		}
	})
	sitePath := "/api/v1/admin/site"
	for _, bad := range []string{`{"ga_enabled":true}`, `{"measurement_id":"<script>"}`, `{"same_as":["javascript:alert(1)"]}`, `{"google_verification":"<meta>"}`, `{"title_template":"{unknown}"}`} {
		if r := call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":1,"discovery":`+bad+`}`); r.Code != 400 {
			t.Fatal(r.Body)
		}
	}
	if r := call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":1,"sidebar":[{"type":"links","id":"x","links":[{"label":"bad","url":"javascript:alert(1)"}]}]}`); r.Code != 400 {
		t.Fatal(r.Body)
	}
	if r := call("GET", "/api/v1/blog/site", ""); !strings.Contains(r.Body.String(), `"home_animations":true`) {
		t.Fatal(r.Body)
	}
	settings := `{"title":"KnowledgeCore","expected_version":1,"home_animations":false,"sidebar":[{"id":"x","type":"markdown","markdown":"visible-card"},{"id":"y","type":"markdown","disabled":true,"markdown":"hidden-card"}],"discovery":{"ga_enabled":true,"measurement_id":"G-KCTEST2026","geo_enabled":true,"no_index":true}}`
	if r := call("PUT", sitePath, settings); r.Code != 200 {
		t.Fatal(r.Body)
	}
	if r := call("PUT", sitePath, settings); r.Code != 409 {
		t.Fatal(r.Body)
	}
	if r := call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":2}`); r.Code != 200 {
		t.Fatal(r.Body)
	}
	if r := call("GET", sitePath, ""); !strings.Contains(r.Body.String(), "G-KCTEST2026") {
		t.Fatal(r.Body)
	}
	if r := call("GET", sitePath, ""); !strings.Contains(r.Body.String(), "hidden-card") {
		t.Fatal(r.Body)
	}
	if r := call("GET", "/api/v1/blog/site", ""); strings.Contains(r.Body.String(), "hidden-card") || !strings.Contains(r.Body.String(), "visible-card") || !strings.Contains(r.Body.String(), `"home_animations":false`) {
		t.Fatal(r.Body)
	}
	if r := call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":3,"home_animations":true,"sidebar":[]}`); r.Code != 200 {
		t.Fatal(r.Body)
	}
	if r := call("GET", "/api/v1/blog/site", ""); !strings.Contains(r.Body.String(), `"sidebar":[]`) || !strings.Contains(r.Body.String(), `"home_animations":true`) {
		t.Fatal(r.Body)
	}
	frame := `[{"scale":100,"x":20,"y":0,"rotate":0,"opacity":0}]`
	pack := `{"id":"spring","version":1,"name":"Spring","hero":` + frame + `,"card":` + frame + `,"sidebar":` + frame + `}`
	motion := `{"library":"spring","duration":750,"stagger":0,"packages":[` + pack + `,` + strings.Replace(pack, "spring", "unused", 1) + `]}`
	saveMotion := func(config string) int {
		return call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":4,"home_motion":`+config+`}`).Code
	}
	for _, bad := range []string{
		`{"library":"missing"}`, `{"duration":1801}`, `{"stagger":-1}`,
		strings.Replace(motion, "unused", "spring", 1), strings.Replace(motion, "unused", "minimal", 1),
		strings.Replace(motion, `"version":1`, `"version":2`, 1),
		strings.Replace(motion, `"scale":100`, `"scale":150`, 1),
		strings.Replace(motion, `"y":0,`, "", 1),
		strings.Replace(motion, `"rotate":0`, `"rotate":null`, 1),
		strings.Replace(motion, `,"opacity":0`, "", 1),
		strings.Replace(motion, `"opacity":0`, `"opacity":1`, 1),
		strings.Replace(motion, `"x":20`, `"script":"alert(1)"`, 1),
	} {
		if code := saveMotion(bad); code != 400 {
			t.Fatalf("invalid motion returned %d: %s", code, bad)
		}
	}
	if code := saveMotion(`{"library":"character-assembly"}`); code != 403 {
		t.Fatalf("character assembly without entitlement: %d", code)
	}
	if code := saveMotion(motion); code != 403 {
		t.Fatalf("motion without entitlement: %d", code)
	}
	service.Content.AllowFeature = func(id string) bool { return id == "motion.advanced" }
	if saveMotion(motion) != 200 || saveMotion(`{"library":"minimal"}`) != 409 {
		t.Fatal("motion version check failed")
	}
	if r := call("GET", "/api/v1/blog/site", ""); !strings.Contains(r.Body.String(), `"id":"spring"`) || strings.Contains(r.Body.String(), "unused") || !strings.Contains(r.Body.String(), `"stagger":0`) {
		t.Fatal(r.Body)
	}
	service.Content.AllowFeature = nil
	if r := call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":5,"home_animations":false}`); r.Code != 200 {
		t.Fatal(r.Body)
	}
	if r := call("GET", "/api/v1/blog/site", ""); strings.Contains(r.Body.String(), "home_motion") {
		t.Fatal(r.Body)
	}
	if r := call("GET", sitePath, ""); !strings.Contains(r.Body.String(), "unused") || !strings.Contains(r.Body.String(), `"library":"spring"`) {
		t.Fatal(r.Body)
	}
	service.Content.AllowFeature = func(id string) bool { return id == "motion.advanced" }
	if r := call("PUT", sitePath, `{"title":"KnowledgeCore","expected_version":6,"home_animations":true,"home_motion":{"library":"character-assembly"}}`); r.Code != 200 {
		t.Fatal(r.Body)
	}
	for _, allowed := range []bool{true, false, true} {
		service.Content.AllowFeature = func(id string) bool { return allowed && id == "motion.advanced" }
		want := "minimal"
		if allowed {
			want = "character-assembly"
		}
		if r := call("GET", "/api/v1/blog/site", ""); !strings.Contains(r.Body.String(), `"library":"`+want+`"`) {
			t.Fatal(r.Body)
		}
		if r := call("GET", sitePath, ""); !strings.Contains(r.Body.String(), `"library":"character-assembly"`) {
			t.Fatal(r.Body)
		}
	}
	service.Content.AllowFeature = nil
	if r := call("GET", base+"/revisions?limit=101", ""); r.Code != 400 {
		t.Fatal("invalid history pagination", r.Code)
	}
	if r := call("POST", base+"/unpublish", `{}`); r.Code != 400 {
		t.Fatal("withdrawal without version", r.Code)
	}
	if r := call("DELETE", base, `{"expected_version":999}`); r.Code != 409 {
		t.Fatal("stale deletion accepted", r.Code)
	}
	if r := call("DELETE", base, fmt.Sprintf(`{"expected_version":%d}`, post.Version)); r.Code != 200 {
		t.Fatal("versioned deletion failed", r.Code, r.Body.String())
	}
}

func TestDisabledAnswerEndpoint(t *testing.T) {
	ctx := t.Context()
	cfg := appoptions.NewOptions().RuntimeConfig()
	cfg.Database.Path = filepath.Join(t.TempDir(), "disabled.db")
	service, err := svc.NewServiceContext(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer service.Close()
	routes, err := New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), service)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	routes.Engine.ServeHTTP(rec, httptest.NewRequest("GET", "/api/v1/blog/ai/config", nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"enabled":false`) {
		t.Fatal("chat advertised without entitlement", rec.Code, rec.Body)
	}
	req := httptest.NewRequest("POST", "/api/v1/blog/ai/chat", strings.NewReader(`{"Question":"test"}`))
	req.Header.Set("Origin", cfg.Identity.WebBaseURL)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-CSRF-Token", "fixture-token")
	req.AddCookie(&http.Cookie{Name: middleware.CSRFCookie, Value: "fixture-token"})
	rec = httptest.NewRecorder()
	routes.Engine.ServeHTTP(rec, req)
	if rec.Code != 503 || len(rec.Result().Cookies()) != 0 {
		t.Fatal("chat session started", rec.Code, rec.Body)
	}
	aiService := service.AI
	view, err := aiService.Config(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, change := range []func(*ai.Settings){
		func(s *ai.Settings) { s.Chat = true },
		func(s *ai.Settings) { s.ChatModel = "other" },
		func(s *ai.Settings) { s.Total++ },
		func(s *ai.Settings) { s.Minute++ },
		func(s *ai.Settings) { s.Daily++ },
		func(s *ai.Settings) { s.Output++ },
		func(s *ai.Settings) { s.ChatOutput = 2048 },
		func(s *ai.Settings) { s.ChatInput = 4096 },
		func(s *ai.Settings) { s.ChatEffort = "none" },
	} {
		v := view.Settings
		change(&v)
		if err := aiService.Save(ctx, ai.Input{Settings: v}); err != ai.ChatDisabled {
			t.Fatal("saved chat settings without entitlement", err)
		}
		if err := aiService.Test(ctx, ai.Input{Settings: v}); err != ai.ChatDisabled {
			t.Fatal("tested chat settings without entitlement", err)
		}
	}
	if err := aiService.Test(ctx, ai.Input{Settings: view.Settings, Target: "chat"}); err != ai.ChatDisabled {
		t.Fatal("explicit chat test without entitlement", err)
	}
	if calls, err := aiService.Calls(ctx, 0, 0); err != nil || len(calls) != 0 {
		t.Fatal("unavailable chat consumed quota", err)
	}
}
