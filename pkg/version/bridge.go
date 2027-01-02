package version

import (
	"context"
	"errors"
)

// BridgeImage matches only a reviewed maintenance image and its exact installed source.
// BridgeImage 只匹配已审核的过渡镜像及指定的旧站版本。
func BridgeImage(current, image string) bool {
	return current == "v3.2.0" && image == "v3.2.1"
}

// BridgeTarget authenticates the installed Pro binding before starting a maintenance job.
// BridgeTarget 在创建过渡任务前验证原有 Pro 绑定。
func BridgeTarget(ctx context.Context, current Info, commit string) (Target, error) {
	if current.Edition != "pro" || !BridgeImage(current.Version, Version) {
		return Target{}, errors.New("unsupported bridge source")
	}
	c := NewChecker()
	c.status.Current = current
	c.status.Combined = true
	c.launcher = true
	s := c.Check(ctx)
	if s.State != "available" || s.Latest == nil || s.Latest.Version != Version || s.Latest.Commit != commit || s.Latest.Edition != "pro" {
		return Target{}, errors.New("signed bridge unavailable")
	}
	return Target{Version: Version, ManifestSHA256: s.Latest.ManifestSHA256}, nil
}
