package v1

import "time"

type Languages struct {
	Primary string   `json:"primary"`
	Enabled []string `json:"enabled"`
	Missing string   `json:"missing"`
	Version int64    `json:"version"`
}
type LanguageInfo struct {
	SourceLocale     string   `json:"source_locale,omitempty"`
	RequestedLocale  string   `json:"requested_locale,omitempty"`
	ResolvedLocale   string   `json:"resolved_locale,omitempty"`
	AvailableLocales []string `json:"available_locales,omitempty"`
}
type TranslationText struct {
	Title          string `json:"title"`
	Summary        string `json:"summary"`
	Body           string `json:"body"`
	SEOTitle       string `json:"seo_title"`
	SEODescription string `json:"seo_description"`
}
type TranslationRequest struct {
	TranslationText
	Action           string `json:"action"`
	ExpectedRevision int64  `json:"expected_revision"`
	ExpectedVersion  int64  `json:"expected_version"`
	SourceRevision   int64  `json:"source_revision"`
}
type TranslationResponse struct {
	TranslationText
	Revision          int64      `json:"revision"`
	Version           int64      `json:"version"`
	PublishedRevision int64      `json:"published_revision"`
	SourceRevision    int64      `json:"source_revision"`
	SourceLocale      string     `json:"source_locale"`
	SourceFormat      string     `json:"source_format"`
	FirstPublishedAt  *time.Time `json:"first_published_at,omitempty"`
}

type TranslationLabel struct {
	Kind         string `json:"kind"`
	ID           string `json:"id"`
	Title        string `json:"title"`
	Revision     int64  `json:"revision"`
	SourceLocale string `json:"source_locale"`
}
