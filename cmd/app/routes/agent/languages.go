package agent

import (
	"context"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type articleRead struct {
	ID       string
	Locale   string `json:"locale,omitempty"`
	Revision int64  `json:"revision,omitempty"`
}
type localizedPageChange struct {
	ID             string `json:"id"`
	Version        int64  `json:"version"`
	Revision       int64  `json:"revision,omitempty"`
	Locale         string `json:"locale,omitempty"`
	SourceRevision int64  `json:"source_revision,omitempty"`
}

func (a *access) owner() content.PageOwner {
	return content.PageOwner{Org: a.site, Actor: a.t.Actor}
}

func (a *access) translation(ctx context.Context, kind, id, locale string, revision int64) (any, error) {
	return a.Content.Translation(ctx, a.owner(), content.TranslationKey{Kind: kind, ID: id, Locale: locale}, revision)
}

// A token with only publish or withdraw scope must never receive draft text.
// 只有发布或撤回权限的令牌不能通过操作结果读取草稿。
func (a *access) changeTranslation(ctx context.Context, kind, id, locale, action string, revision, version, source int64, text content.TranslationText) (any, error) {
	switch action {
	case "update":
		action = "save"
	case "publish", "unpublish":
	default:
		return nil, content.ErrInvalid
	}
	v, e := a.Content.ChangeTranslation(ctx, a.owner(), content.TranslationChange{
		TranslationKey: content.TranslationKey{Kind: kind, ID: id, Locale: locale}, TranslationText: text, Action: action, Revision: revision, Version: version, SourceRevision: source,
	})
	if e != nil {
		return nil, e
	}
	return toolResult{map[string]any{"id": id, "locale": locale, "revision": v.Revision, "published_revision": v.PublishedRevision, "version": v.Version}, v}, nil
}
func (a *access) languageTools(s *mcp.Server) {
	add(s, a, "read", "languages", "读取开放语言、默认语言、缺译规则和版本。", func(ctx context.Context, _ struct{}) (any, error) { return a.Content.Languages(ctx) })
	add(s, a, "site", "save_languages", "更新站点语言，需传回 Version。Missing 可选 prefer、include 或 separate。", func(ctx context.Context, in content.Languages) (any, error) {
		return nil, a.Content.SaveLanguages(ctx, a.owner(), in)
	})
}
