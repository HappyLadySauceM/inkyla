package application

import (
	"reflect"
	"regexp"
	"strings"
	"unicode/utf8"
)

type MotionFrame struct {
	X       int `json:"x"`
	Y       int `json:"y"`
	Scale   int `json:"scale"`
	Rotate  int `json:"rotate"`
	Opacity int `json:"opacity"`
}

type MotionPackage struct {
	Version int           `json:"version"`
	ID      string        `json:"id"`
	Name    string        `json:"name"`
	Hero    []MotionFrame `json:"hero"`
	Card    []MotionFrame `json:"card"`
	Sidebar []MotionFrame `json:"sidebar"`
}

type HomeMotion struct {
	Library  string          `json:"library"`
	Duration int             `json:"duration,omitempty"`
	Stagger  *int            `json:"stagger,omitempty"`
	Packages []MotionPackage `json:"packages,omitempty"`
}

var motionID = regexp.MustCompile(`^[a-z][a-z0-9-]{0,39}$`)

func builtinMotion(id string) bool {
	switch id {
	case "", "character-assembly", "minimal", "inkyla:ink-wipe", "inkyla:page-turn", "inkyla:soft-zoom":
		return true
	}
	return false
}

// RequiresAdvancedChange allows existing settings to survive unrelated edits and
// lets owners return to built-in effects without discarding saved packages.
// RequiresAdvancedChange 允许保留旧配置修改其他字段，也允许切回内置动效而不丢失已存的包。
func (m HomeMotion) RequiresAdvancedChange(previous *HomeMotion) bool {
	var old HomeMotion
	if previous != nil {
		old = *previous
	}
	if m.Duration != 0 && m.Duration != old.Duration ||
		m.Stagger != nil && (old.Stagger == nil || *m.Stagger != *old.Stagger) ||
		(m.Library == "character-assembly" || !builtinMotion(m.Library)) && m.Library != old.Library {
		return true
	}
	return len(m.Packages) != 0 && !reflect.DeepEqual(m.Packages, old.Packages)
}

func (m HomeMotion) valid() bool {
	if len(m.Packages) > 8 || m.Duration != 0 && (m.Duration < 250 || m.Duration > 1800) ||
		m.Stagger != nil && (*m.Stagger < 0 || *m.Stagger > 200) {
		return false
	}
	ids := map[string]bool{}
	for _, p := range m.Packages {
		if p.Version != 1 || !motionID.MatchString(p.ID) || builtinMotion(p.ID) || ids[p.ID] || strings.TrimSpace(p.Name) == "" || utf8.RuneCountInString(p.Name) > 40 {
			return false
		}
		ids[p.ID] = true
		for _, frames := range [][]MotionFrame{p.Hero, p.Card, p.Sidebar} {
			if len(frames) < 1 || len(frames) > 6 || frames[0].Opacity != 0 {
				return false
			}
			for _, f := range frames {
				if f.X < -120 || f.X > 120 || f.Y < -120 || f.Y > 120 || f.Rotate < -45 || f.Rotate > 45 || f.Scale < 60 || f.Scale > 140 || f.Opacity < 0 || f.Opacity > 100 {
					return false
				}
			}
		}
	}
	return builtinMotion(m.Library) || ids[m.Library]
}
