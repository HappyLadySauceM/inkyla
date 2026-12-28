package svc

import (
	"path/filepath"

	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
)

func licensePath(db config.DatabaseConfig) string {
	if db.Driver == "sqlite" {
		return db.Path + ".license"
	}
	return filepath.Join("data", "knowledge-core.license")
}

// RegisterProDownloads configures the launcher to read the API's binding without creating keys or state.
// RegisterProDownloads 让启动器只读 API 已保存的绑定，不创建密钥或改写状态。
func RegisterProDownloads(db config.DatabaseConfig) error {
	client := version.NewProClient(licensePath(db), func() ([]byte, error) {
		return accessKey(db, func() error { return version.ErrProBinding })
	})
	if client == nil {
		return nil
	}
	return version.RegisterProSource(client)
}
