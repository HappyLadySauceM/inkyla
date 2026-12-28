package domain

import "slices"

type Locale string

// SupportedLocales returns the canonical codes accepted in persistent data and URLs.
// SupportedLocales 返回持久化数据和网址可使用的规范语言代码。
func SupportedLocales() []Locale {
	return []Locale{"zh-CN", "zh-TW", "en", "ja", "ko", "fr", "de", "es", "pt", "ru"}
}

type MissingTranslation string

const (
	PreferTranslations MissingTranslation = "prefer"
	IncludeOriginals   MissingTranslation = "include"
	SeparateLanguages  MissingTranslation = "separate"
)

type SiteLanguages struct {
	primary Locale
	enabled []Locale
	missing MissingTranslation
}

// NewSiteLanguages defaults a new site to its primary language alone.
// NewSiteLanguages 让新站默认仅开放站点主语言。
func NewSiteLanguages(primary Locale, enabled []Locale, missing MissingTranslation) (SiteLanguages, error) {
	if enabled == nil {
		enabled = []Locale{primary}
	}
	if !slices.Contains(enabled, primary) || len(enabled) > len(SupportedLocales()) {
		return SiteLanguages{}, ErrInvalid
	}
	for i, code := range enabled {
		if !slices.Contains(SupportedLocales(), code) || slices.Contains(enabled[:i], code) {
			return SiteLanguages{}, ErrInvalid
		}
	}
	if missing == "" {
		missing = PreferTranslations
	}
	switch missing {
	case PreferTranslations, IncludeOriginals, SeparateLanguages:
		return SiteLanguages{primary, slices.Clone(enabled), missing}, nil
	default:
		return SiteLanguages{}, ErrInvalid
	}
}

func (s SiteLanguages) Default() Locale             { return s.primary }
func (s SiteLanguages) Enabled() []Locale           { return slices.Clone(s.enabled) }
func (s SiteLanguages) Missing() MissingTranslation { return s.missing }

type ReadingSurface uint8

const (
	Detail ReadingSurface = iota + 1
	Listing
	ExpandedListing
	LocalizedFeed
	LanguageIndex
)

type PublishedVersion struct {
	locale   Locale
	revision int64
}

func (v PublishedVersion) Locale() Locale  { return v.locale }
func (v PublishedVersion) Revision() int64 { return v.revision }

// Resolve reads only published pointers for one visible item. A zero source pointer
// suppresses every language, even when an older translation pointer still exists.
// Resolve 只读取单个可见内容的公开指针。原文没有公开版本时，所有语言一并隐藏，
// 即使旧译文指针仍在也不返回。
func (s SiteLanguages) Resolve(surface ReadingSurface, requested, source Locale, published map[Locale]int64) (PublishedVersion, error) {
	if surface < Detail || surface > LanguageIndex {
		return PublishedVersion{}, ErrInvalid
	}
	if !slices.Contains(s.enabled, requested) || !slices.Contains(SupportedLocales(), source) || published[source] <= 0 {
		return PublishedVersion{}, ErrNotFound
	}
	if revision := published[requested]; revision > 0 {
		return PublishedVersion{requested, revision}, nil
	}
	if !slices.Contains(s.enabled, source) || s.missing == SeparateLanguages || surface == LocalizedFeed || surface == LanguageIndex || (surface == Listing && s.missing == PreferTranslations) {
		return PublishedVersion{}, ErrNotFound
	}
	return PublishedVersion{source, published[source]}, nil
}
