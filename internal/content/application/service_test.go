package application

import (
	"context"
	"errors"
	"testing"
)

type workFunc func(context.Context, func(Transaction) error) error

func (w workFunc) Within(ctx context.Context, fn func(Transaction) error) error { return w(ctx, fn) }

func TestHistoryPaginationRejectsInvalidRequestsBeforeTransaction(t *testing.T) {
	service := New(workFunc(func(context.Context, func(Transaction) error) error {
		t.Fatal("invalid pagination opened transaction")
		return nil
	}), nil)
	for _, query := range []ArticleQuery{{Offset: -1}, {Limit: 101}, {Limit: -1}} {
		if _, err := service.Revisions(context.Background(), query); !errors.Is(err, ErrInvalid) {
			t.Fatal(err)
		}
	}
}

func TestInvalidTermActionDoesNotFallThroughToUpdate(t *testing.T) {
	service := New(nil, nil)
	if err := service.SaveTerm(t.Context(), Term{Kind: "tags", Slug: "notes", Name: "随笔"}, 0); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
}

func TestSidebarLabelsOnlyIncludeVisibleValues(t *testing.T) {
	v := Site{Sidebar: []SidebarItem{
		{SidebarFields: SidebarFields{ID: "one", Type: "profile", Custom: true, Nickname: "Nick", Bio: "secret", Hide: []string{"bio"}, Markdown: "secret"}},
		{SidebarFields: SidebarFields{ID: "two", Type: "links", Title: "Links"}, Links: []SidebarLink{{Label: "First", URL: "/secret"}, {Label: "Second", URL: "/second"}}},
		{SidebarFields: SidebarFields{ID: "three", Type: "markdown", Markdown: "secret", Disabled: true}},
		{SidebarFields: SidebarFields{ID: "four", Type: "profile", Nickname: "secret"}},
	}}
	if e := v.IdentifyLinks(Site{}); e != nil {
		t.Fatal(e)
	}
	fields := v.PublicText()["site"]
	for _, p := range fields {
		if *p == "secret" || *p == "/secret" {
			t.Fatal("private text exported")
		}
	}
	links := v.Sidebar[1].Links
	key := "sidebar-link-" + links[0].ID
	links[0], links[1] = links[1], links[0]
	links[1].URL = "/new"
	if e := v.IdentifyLinks(Site{}); e != nil {
		t.Fatal(e)
	}
	if p := v.PublicText()["site"][key]; p == nil || *p != "First" {
		t.Fatal("label did not follow link")
	}
}
