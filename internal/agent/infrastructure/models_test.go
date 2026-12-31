package infrastructure

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
)

func TestSharedModels(t *testing.T) {
	ctx := t.Context()
	store, _ := agentStore(t)
	service := app.New(store, NewProvider(base64.StdEncoding.EncodeToString(make([]byte, 32))))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Model    string
			Effort   string `json:"reasoning_effort"`
			Output   int    `json:"max_tokens"`
			Messages []app.Message
		}
		if r.Header.Get("Authorization") != "Bearer private-test-value" || json.NewDecoder(r.Body).Decode(&body) != nil || body.Model != "example" || body.Effort != "high" || body.Output != 1500 || len(body.Messages) != 2 || len(body.Messages[1].Content) >= 12000 {
			t.Error("incorrect profile")
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"summary"}}]}`))
	}))
	defer server.Close()
	cfg, err := service.Config(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err = service.Save(ctx, app.Input{Settings: cfg.Settings, Key: "legacy-value"}); err != nil {
		t.Fatal(err)
	}
	m := app.Model{Name: "Local", Model: "example", URL: server.URL, Input: 1024, Output: 1500, Effort: "high"}
	if err = service.SaveModel(ctx, cfg.Version, m, "key", false); err != app.Conflict {
		t.Fatal(err)
	}
	if err = service.SaveModel(ctx, cfg.Version+1, m, "private-test-value", false); err != nil {
		t.Fatal(err)
	}
	cfg, err = service.Config(ctx)
	if err != nil || len(cfg.Models) != 1 || !cfg.HasKey {
		t.Fatal(err)
	}
	_, raw, _ := store.Load(ctx)
	public, _ := json.Marshal(cfg)
	if strings.Contains(raw, "private-test-value") || strings.Contains(raw, "legacy-value") || strings.Contains(string(public), "Sealed") {
		t.Fatal("secret exposure")
	}
	m = cfg.Models[0]
	m.URL += "/changed"
	if err = service.SaveModel(ctx, cfg.Version, m, "", false); err != app.Invalid {
		t.Fatal("key reused at another endpoint", err)
	}
	m.URL = server.URL
	m.Name = "Updated"
	if err = service.SaveModel(ctx, cfg.Version, m, "", false); err != nil {
		t.Fatal(err)
	}
	cfg, err = service.Config(ctx)
	if err != nil || cfg.Models[0] != m {
		t.Fatal(err)
	}
	cfg.Summary = true
	cfg.SummaryModel = "@model/unknown"
	if err = service.Save(ctx, app.Input{Settings: cfg.Settings}); err != app.Invalid {
		t.Fatal("unknown model", err)
	}
	cfg.SummaryModel = m.ID
	if err = service.Save(ctx, app.Input{Settings: cfg.Settings}); err != nil {
		t.Fatal(err)
	}
	if err = service.SaveModel(ctx, cfg.Version+1, m, "", true); err != app.Invalid {
		t.Fatal("deleted selected model", err)
	}
	if result, err := service.Summarize(ctx, app.Draft{Body: strings.Repeat("test", 3000)}); err != nil || result != "summary" {
		t.Fatal(err)
	}
}
