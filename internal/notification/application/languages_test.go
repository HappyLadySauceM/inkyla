package application

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
)

func TestLocalizedMail(t *testing.T) {
	data, err := os.ReadFile("../../../web/src/lib/i18n/locales.json")
	if err != nil {
		t.Fatal(err)
	}
	var languages map[string]string
	if err = json.Unmarshal(data, &languages); err != nil {
		t.Fatal(err)
	}
	key := make([]byte, 32)
	service, err := newTestService(&outboxStub{}, transportStub(func(context.Context, string, string, string) error { return nil }), key)
	if err != nil {
		t.Fatal(err)
	}
	if len(service.templates) != len(languages) {
		t.Fatal("mail languages differ from product languages")
	}
	now := time.Now().UTC()
	link := "https://example.org/action?token=test-only&v=2"
	cmd := EmailCommand{Recipient: "reader@example.org", Variables: map[string]string{"action_url": link}, AvailableAt: now, ExpiresAt: now.Add(90 * time.Minute)}
	for _, id := range []TemplateID{TemplatePasswordReset, TemplateEmailVerification, "security-alert"} {
		cmd.Template = id
		for code := range languages {
			cmd.Locale = code
			prepared, err := service.Prepare(t.Context(), cmd)
			if err != nil {
				t.Fatalf("%s/%s: %v", code, id, err)
			}
			body, err := cryptoutil.NewCrypto(key).Open(prepared.Ciphertext)
			if err != nil || strings.Count(body, link) != 1 || strings.Contains(body, "{{") || strings.Contains(prepared.Ciphertext, link) || prepared.Subject != service.templates[code][id].subject {
				t.Fatalf("incorrect message %s/%s", code, id)
			}
			duration := "90"
			if code == "en" {
				duration = "1 hour and 30 minutes"
			}
			if strings.Contains(body, duration) != (id != "security-alert") {
				t.Fatalf("incorrect expiration %s/%s", code, id)
			}
			cmd.ExpiresAt = cmd.ExpiresAt.Add(time.Second)
			if id != "security-alert" {
				if _, err := service.Prepare(t.Context(), cmd); !errors.Is(err, ErrUnsupportedExpiry) {
					t.Fatal("rounded expiration")
				}
			}
			cmd.ExpiresAt = cmd.ExpiresAt.Add(-time.Second)
		}
	}
	cmd.Locale = "../en"
	if _, err = service.Prepare(t.Context(), cmd); err != ErrUnknownTemplate {
		t.Fatal("unsupported locale accepted")
	}
}
