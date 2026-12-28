package application

import (
	"context"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	"slices"
)

// LanguagePreferences are private to the account and never part of a public profile.
// LanguagePreferences 仅供本人使用，不进入公开资料。
type LanguagePreferences struct{ Reading, Admin string }

var ErrLanguage = errors.New("invalid language preference")

func (s *Service) LanguagePreferences(ctx context.Context, id string) (LanguagePreferences, error) {
	if !domain.ValidID(id) {
		return LanguagePreferences{}, ErrNotFound
	}
	return s.deps.Profiles.Languages(ctx, id)
}

// SetLanguage changes only the selected surface, allowing separate tabs to update independently.
// SetLanguage 只更新当前场景，前后台并发选择互不覆盖。
func (s *Service) SetLanguage(ctx context.Context, id, scope, locale string) error {
	if !domain.ValidID(id) {
		return ErrNotFound
	}
	if (scope != "reading" && scope != "admin") || !slices.Contains([]string{"", "zh-CN", "zh-TW", "en", "ja", "ko", "fr", "de", "es", "pt", "ru"}, locale) {
		return ErrLanguage
	}
	return s.deps.Profiles.SetLanguage(ctx, id, scope, locale)
}
