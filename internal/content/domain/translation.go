package domain

import (
	"strings"
	"unicode/utf8"
)

// Translation tracks independent draft and public pointers for one language.
// Translation 管理一种语言独立的草稿和公开修订。
type Translation struct {
	revision, published, version int64
}

func RestoreTranslation(revision, published, version int64) (Translation, error) {
	if revision < 0 || published < 0 || published > revision || version < revision || (version == 0) != (revision == 0) {
		return Translation{}, ErrInvalid
	}
	return Translation{revision, published, version}, nil
}
func (t Translation) Revision() int64  { return t.revision }
func (t Translation) Published() int64 { return t.published }
func (t Translation) Version() int64   { return t.version }

// Change guards both the current draft and changes to its publication state.
// Change 同时校验当前稿件与发布状态，避免撤回后被旧请求重新公开。
func (t *Translation) Change(action string, revision, version int64) error {
	if version != t.version || revision != t.revision {
		return ErrConflict
	}
	switch action {
	case "save":
		t.revision++
	case "publish":
		if t.revision == 0 || t.published == t.revision {
			return ErrConflict
		}
		t.published = t.revision
	case "unpublish":
		if t.published == 0 {
			return ErrConflict
		}
		t.published = 0
	default:
		return ErrInvalid
	}
	t.version++
	return nil
}

func ValidateTranslation(title, summary, body, seoTitle, seoDescription string) error {
	for _, v := range []string{title, summary, body, seoTitle, seoDescription} {
		if !utf8.ValidString(v) || strings.ContainsRune(v, 0) {
			return ErrInvalid
		}
	}
	if strings.TrimSpace(title) == "" || utf8.RuneCountInString(title) > 200 || utf8.RuneCountInString(summary) > 500 || len(body) > 512<<10 || utf8.RuneCountInString(seoTitle) > 200 || utf8.RuneCountInString(seoDescription) > 2000 {
		return ErrInvalid
	}
	return nil
}
