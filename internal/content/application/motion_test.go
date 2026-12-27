package application

import "testing"

func TestHomeMotionChanges(t *testing.T) {
	zero := 0
	timing := 36
	frame := []MotionFrame{{Scale: 100}}
	pack := MotionPackage{Version: 1, ID: "ink-wipe", Name: "笔触", Card: frame, Sidebar: frame, Hero: frame}
	old := HomeMotion{Library: pack.ID, Duration: 900, Stagger: &timing, Packages: []MotionPackage{pack}}
	for _, id := range []string{"", "minimal", "inkyla:ink-wipe", "inkyla:page-turn", "inkyla:soft-zoom"} {
		base := HomeMotion{Library: id}
		if !base.valid() || base.RequiresAdvancedChange(nil) || base.RequiresAdvancedChange(&old) {
			t.Fatalf("cannot choose %q", id)
		}
		base.Packages = old.Packages
		if !base.valid() || base.RequiresAdvancedChange(&old) || !base.RequiresAdvancedChange(nil) ||
			!old.RequiresAdvancedChange(&base) {
			t.Fatalf("cannot preserve packages when switching to %q", id)
		}
	}
	if !old.valid() || old.RequiresAdvancedChange(&old) || (HomeMotion{Library: "bogus"}).valid() {
		t.Fatal("existing settings or unsupported library")
	}
	assembly := HomeMotion{Library: "character-assembly"}
	if !assembly.valid() || !assembly.RequiresAdvancedChange(nil) || !assembly.RequiresAdvancedChange(&old) || assembly.RequiresAdvancedChange(&assembly) {
		t.Fatal("only an unchanged selection may retain character assembly without authorization")
	}
	changed := pack
	changed.Name = "新版"
	for _, m := range []HomeMotion{
		{Duration: 500}, {Stagger: &zero}, {Packages: []MotionPackage{changed}}, old,
	} {
		if !m.valid() || !m.RequiresAdvancedChange(nil) {
			t.Fatalf("new configuration must require advanced access: %+v", m)
		}
		if m.Duration != old.Duration && !m.RequiresAdvancedChange(&old) {
			t.Fatalf("changed configuration must require advanced access: %+v", m)
		}
	}
}
