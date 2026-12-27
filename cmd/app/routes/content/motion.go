package content

import (
	v1 "github.com/HappyLadySauceM/inkyla/cmd/app/types/api/v1"
	"github.com/HappyLadySauceM/inkyla/internal/content/application"
)

func motionCommand(in *v1.HomeMotion) (*application.HomeMotion, bool) {
	if in == nil {
		return nil, true
	}
	out := &application.HomeMotion{Library: in.Library, Duration: in.Duration, Stagger: in.Stagger}
	for _, p := range in.Packages {
		pack := application.MotionPackage{ID: p.ID, Name: p.Name, Version: p.Version}
		if !decodeFrames(p.Hero, &pack.Hero) || !decodeFrames(p.Card, &pack.Card) || !decodeFrames(p.Sidebar, &pack.Sidebar) {
			return nil, false
		}
		out.Packages = append(out.Packages, pack)
	}
	return out, true
}

// decodeFrames distinguishes an explicit zero from a missing or null field.
// decodeFrames 区分合法的零值与缺失或为 null 的关键帧字段。
func decodeFrames(items []v1.MotionFrame, dst *[]application.MotionFrame) bool {
	for _, f := range items {
		if f.X == nil || f.Y == nil || f.Scale == nil || f.Rotate == nil || f.Opacity == nil {
			return false
		}
		*dst = append(*dst, application.MotionFrame{X: *f.X, Y: *f.Y, Scale: *f.Scale, Rotate: *f.Rotate, Opacity: *f.Opacity})
	}
	return true
}

// motionResponse keeps unused packages out of the public site payload.
// motionResponse 仅向访客提供当前启用的动效包。
func motionResponse(in *application.HomeMotion, admin, enabled bool) *v1.HomeMotion {
	if in == nil || !admin && !enabled {
		return nil
	}
	out := &v1.HomeMotion{Library: in.Library, Duration: in.Duration, Stagger: in.Stagger}
	frames := func(items []application.MotionFrame) []v1.MotionFrame {
		result := make([]v1.MotionFrame, len(items))
		for i, f := range items {
			result[i] = v1.MotionFrame{X: &f.X, Y: &f.Y, Scale: &f.Scale, Rotate: &f.Rotate, Opacity: &f.Opacity}
		}
		return result
	}
	for _, p := range in.Packages {
		if admin || p.ID == in.Library {
			out.Packages = append(out.Packages, v1.MotionPackage{ID: p.ID, Name: p.Name, Version: p.Version, Hero: frames(p.Hero), Card: frames(p.Card), Sidebar: frames(p.Sidebar)})
		}
	}
	return out
}

// @Summary 查询部署动效是否可用
// @Tags content
// @Success 200 {object} common.BaseResponse{data=v1.MotionConfigResponse}
// @Router /api/v1/blog/motion/config [get]
func motionConfigContract() {}
