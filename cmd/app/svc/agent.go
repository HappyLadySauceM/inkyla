package svc

import (
	"log/slog"
	"os"
	"path/filepath"

	"github.com/HappyLadySauceM/inkyla/cmd/app/routes/agent"
	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	infra "github.com/HappyLadySauceM/inkyla/internal/agent/infrastructure"
	identity "github.com/HappyLadySauceM/inkyla/internal/identity/application"
	idinfra "github.com/HappyLadySauceM/inkyla/internal/identity/infrastructure"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
)

// Only trusted modules compiled into this package register factories during init.
// 只有编译到本包中的可信模块可以在初始化阶段注册工厂。
var instanceExtensions []func(*ServiceContext) agent.ExtensionV1
var extensionFactories []func(config.DatabaseConfig, []byte) agent.ExtensionV1

func localAIKey(path string) (string, error) {
	return localKey(path, ".kc-ai-*", nil)
}

func (s *ServiceContext) configureAgent(db config.DatabaseConfig) {
	s.MCP = identity.MCPAccess{Auth: s.Identity, Store: idinfra.MCPStore{DB: s.DB}}
	secret := os.Getenv("KNOWLEDGE_CORE_AI_ENCRYPTION_KEY")
	if secret == "" {
		path := filepath.Join("data", "knowledge-core.ai-key")
		if db.Driver == "sqlite" {
			path = db.Path + ".ai-key"
		}
		var err error
		secret, err = localAIKey(path)
		if err != nil {
			slog.Warn("AI key file unavailable", "error", err)
		}
	}
	provider := infra.NewProvider(secret)
	s.AI = app.New(infra.NewStore(s.SQL, db.Driver), provider)
}
