package application

import (
	"context"
	"crypto/sha256"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
)

// Label is one public display value. A slug or link identity is never model input.
// Label 只包含一条公开展示文案。别名和链接标识不作为待译文本。
type Label struct {
	OrganizationID, Kind, ResourceID, Title, SourceLocale string
	Revision                                              int64
	Active                                                bool
}

func IsLabel(kind string) bool {
	switch kind {
	case "site", "navigation", "categories", "tags":
		return true
	}
	return false
}

func (s *Service) Labels(ctx context.Context, o PageOwner) (items []Label, err error) {
	err = s.withPageOwner(ctx, o, func(tx Transaction) error {
		var e error
		items, e = tx.Articles.Labels(ctx, o.Org)
		return e
	})
	return
}

func validLabel(k TranslationKey, t TranslationText) bool {
	limit := 4000
	if k.Kind == "site" && strings.HasPrefix(k.ID, "sidebar-markdown-") {
		limit = 10000
	}
	return strings.TrimSpace(t.Title) != "" && utf8.ValidString(t.Title) && utf8.RuneCountInString(t.Title) <= limit && !strings.ContainsRune(t.Title, 0) && t == (TranslationText{Title: t.Title})
}

// Stable IDs survive reordering, edits to the destination and renames. Derive IDs for legacy entries only.
// 持久标识随导航项移动、改名或更换链接保留。仅对缺少标识的旧数据生成标识。
func linkID(section string, index int, name string) string {
	h := sha256.Sum256([]byte(fmt.Sprintf("%s/%d/%s", section, index, name)))
	h[6] = h[6]&15 | 64
	h[8] = h[8]&63 | 128
	return fmt.Sprintf("%x-%x-%x-%x-%x", h[:4], h[4:6], h[6:8], h[8:10], h[10:16])
}

func (v *Site) IdentifyLinks(previous Site) error {
	seen := map[string]bool{}
	assign := func(id *string, section string, i int, name string) error {
		if *id == "" {
			*id = linkID(section, i, name)
		}
		if !domain.ValidArticleID(*id) || seen[*id] {
			return ErrInvalid
		}
		seen[*id] = true
		return nil
	}
	for _, pair := range []struct {
		section    string
		links, old []FooterLink
	}{
		{"top", v.Navigation, previous.Navigation}, {"bottom", v.BottomLinks, previous.BottomLinks}, {"footer", v.FooterLinks, previous.FooterLinks},
	} {
		groups := map[string]string{}
		for i := range pair.links {
			x := &pair.links[i]
			if x.ID == "" {
				for _, p := range pair.old {
					if !seen[p.ID] && p.Label == x.Label && p.PageID == x.PageID && p.URL == x.URL {
						x.ID = p.ID
						break
					}
				}
				if x.ID == "" {
					for _, p := range pair.old {
						if !seen[p.ID] && (p.Label == x.Label || p.PageID == x.PageID && p.URL == x.URL) {
							x.ID = p.ID
							break
						}
					}
				}
			}
			if err := assign(&x.ID, pair.section, i, x.Label); err != nil {
				return err
			}
			if x.Group == "" {
				x.GroupID = ""
				continue
			}
			if id := groups[x.Group]; id != "" {
				x.GroupID = id
				continue
			}
			if x.GroupID == "" {
				for _, p := range pair.old {
					if p.Group == x.Group {
						x.GroupID = p.GroupID
						break
					}
				}
			}
			if err := assign(&x.GroupID, pair.section+"-group", 0, x.Group); err != nil {
				return err
			}
			groups[x.Group] = x.GroupID
		}
	}
	for i := range v.Sidebar {
		w := &v.Sidebar[i]
		for j := range w.Links {
			link := &w.Links[j]
			if link.ID == "" {
				for _, old := range previous.Sidebar {
					if old.ID != w.ID {
						continue
					}
					for _, l := range old.Links {
						if !seen[l.ID] && l.Label == link.Label && l.URL == link.URL {
							link.ID = l.ID
							break
						}
					}
					if link.ID == "" {
						for _, l := range old.Links {
							if !seen[l.ID] && (l.Label == link.Label || l.URL == link.URL) {
								link.ID = l.ID
								break
							}
						}
					}
				}
			}
			if err := assign(&link.ID, "sidebar-"+w.ID, j, link.Label); err != nil {
				return err
			}
		}
	}
	for i := range v.SocialLinks {
		x := &v.SocialLinks[i]
		if x.ID == "" {
			for _, p := range previous.SocialLinks {
				if !seen[p.ID] && p.Platform == x.Platform && (p.URL == x.URL || p.Label == x.Label) {
					x.ID = p.ID
					break
				}
			}
		}
		if err := assign(&x.ID, "social", i, x.Label); err != nil {
			return err
		}
	}
	return nil
}

// PublicText is the allowlist for both publication and display. Do not include credentials or link targets.
// PublicText 是发布与展示共用的白名单，不包含凭据、地址与隐藏内容。
func (v *Site) PublicText() map[string]map[string]*string {
	nav := map[string]*string{}
	for _, links := range [][]FooterLink{v.Navigation, v.BottomLinks, v.FooterLinks} {
		for i := range links {
			x := &links[i]
			if x.Hidden {
				continue
			}
			nav[x.ID] = &x.Label
			if x.Group != "" {
				nav[x.GroupID] = &x.Group
			}
		}
	}
	for i := range v.SocialLinks {
		x := &v.SocialLinks[i]
		if x.Enabled {
			nav[x.ID] = &x.Label
		}
	}
	site := map[string]*string{"title": &v.Title, "description": &v.Description, "nickname": &v.Nickname, "bio": &v.Bio, "slogan": &v.Slogan, "subtitle": &v.Subtitle, "announcement": &v.Announcement, "copyright": &v.Copyright, "seo_title": &v.SEOTitle, "seo_description": &v.SEODescription}
	// Export only fields rendered by the active widget type. Old form values may be private.
	// 仅导出当前组件展示的字段，切换组件后残留的设置可能属于私有内容。
	for i := range v.Sidebar {
		w := &v.Sidebar[i]
		if w.Disabled || len(w.Exclude) == 4 && slices.Contains(w.Exclude, "home") && slices.Contains(w.Exclude, "categories") && slices.Contains(w.Exclude, "tags") && slices.Contains(w.Exclude, "archives") {
			continue
		}
		id := linkID("sidebar", 0, w.ID)
		add := func(name string, text *string) { site["sidebar-"+name+"-"+id] = text }
		switch w.Type {
		case "profile":
			if w.Custom {
				if !slices.Contains(w.Hide, "name") {
					add("nickname", &w.Nickname)
				}
				if !slices.Contains(w.Hide, "bio") {
					add("bio", &w.Bio)
				}
			}
			if !slices.Contains(w.Hide, "button") {
				add("button", &w.Button)
			}
		case "markdown":
			if strings.TrimSpace(w.Markdown) == "" {
				continue
			}
			add("markdown", &w.Markdown)
		case "image":
			if w.Image == "" {
				continue
			}
			add("alt", &w.Alt)
		case "links":
			if len(w.Links) == 0 {
				continue
			}
			for j := range w.Links {
				l := &w.Links[j]
				site["sidebar-link-"+l.ID] = &l.Label
			}
		}
		add("title", &w.Title)
	}
	return map[string]map[string]*string{"site": site, "navigation": nav}
}

func (s *Service) LocalizedSite(ctx context.Context, locale string) (Site, error) {
	v, e := s.Site(ctx)
	if e != nil {
		return v, e
	}
	if e = v.IdentifyLinks(Site{}); e != nil || locale == "" {
		return v, e
	}
	labels, e := s.public.PublicLabels(ctx, locale, true)
	if e != nil {
		return v, e
	}
	fields := v.PublicText()
	for _, l := range labels {
		if p := fields[l.Kind][l.ResourceID]; p != nil && *p == l.Source {
			*p = l.Title
		}
	}
	groups := map[string]string{}
	for _, links := range [][]FooterLink{v.Navigation, v.BottomLinks, v.FooterLinks} {
		for _, x := range links {
			if !x.Hidden && x.GroupID != "" {
				groups[x.GroupID] = x.Group
			}
		}
	}
	for _, links := range [][]FooterLink{v.Navigation, v.BottomLinks, v.FooterLinks} {
		for i, x := range links {
			if !x.Hidden && x.GroupID != "" {
				links[i].Group = groups[x.GroupID]
			}
		}
	}
	return v, nil
}

type PublicLabel struct{ Kind, ResourceID, Source, Title string }

func (s *Service) LocalizedTerms(ctx context.Context, locale string) ([]Term, error) {
	rows, e := s.Terms(ctx)
	if e != nil || locale == "" {
		return rows, e
	}
	labels, e := s.public.PublicLabels(ctx, locale, false)
	if e != nil {
		return nil, e
	}
	names := map[[2]string]PublicLabel{}
	for _, l := range labels {
		names[[2]string{l.Kind, l.ResourceID}] = l
	}
	for i, x := range rows {
		if l, ok := names[[2]string{x.Kind, x.Slug}]; ok && l.Source == x.Name {
			rows[i].Name = l.Title
		}
	}
	return rows, nil
}
