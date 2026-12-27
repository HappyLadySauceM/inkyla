package agent

import (
	"encoding/json"
	"testing"

	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
)

func TestSiteBackgroundPatch(t *testing.T) {
	const id = "3ef9ef8b-7faa-45f9-909d-542df335374c"
	var site content.Site
	for _, step := range []struct{ body, expected string }{
		{`{"home_background_asset_id":"` + id + `"}`, id},
		{`{"title":"Edited"}`, id},
		{`{"home_background_asset_id":""}`, ""},
	} {
		var patch sitePatch
		if err := json.Unmarshal([]byte(step.body), &patch); err != nil {
			t.Fatal(err)
		}
		patch.apply(&site)
		if site.HomeBackgroundID() != step.expected || siteFields(site)["首页背景图"] != step.expected {
			t.Fatalf("background patch or audit mismatch for %s", step.body)
		}
	}
}
