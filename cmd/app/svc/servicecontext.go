// Package svc owns database and cache connections for one running API process.
// Package svc 管理单个 API 进程的数据库和缓存连接。
package svc

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/HappyLadySauceM/inkyla/cmd/app/routes/agent"
	agentapp "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	idapp "github.com/HappyLadySauceM/inkyla/internal/identity/application"
	mediaapp "github.com/HappyLadySauceM/inkyla/internal/media/application"
	notificationapp "github.com/HappyLadySauceM/inkyla/internal/notification/application"
	orgapp "github.com/HappyLadySauceM/inkyla/internal/organization/application"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/HappyLadySauceM/inkyla/pkg/ephemeral"
	"github.com/HappyLadySauceM/inkyla/pkg/observability"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"io"
	"sync"
)

// ServiceContext groups dependencies shared by handlers and health probes.
// ServiceContext 聚合处理器与健康检查共用的依赖。
type ServiceContext struct {
	ProDownloads     *version.ProClient
	Extensions       []agent.ExtensionV1
	AI               *agentapp.Service
	MCP              idapp.MCPAccess
	Observability    *observability.Runtime
	DB               *database.DB
	Cache            ephemeral.Store
	SQL              *sql.DB
	maintenanceLease io.Closer
	Content          *content.Service
	Media            *mediaapp.Service
	mediaBytes       mediaapp.BlobStore
	Identity         *idapp.Service
	Organization     *orgapp.Service
	Notification     *notificationapp.Service
	workerCancel     context.CancelFunc
	workerDone       chan struct{}
	workerMu         sync.Mutex
	closed           bool
	closeOnce        sync.Once
	closeErr         error
}

// NewServiceContext opens the selected database and temporary-state backends within one startup deadline.
// NewServiceContext 在统一启动期限内打开所选数据库与临时状态后端。
//
// Parameters are the parent startup context and a validated runtime configuration. Both health checks share StartupTimeout.
// 参数为启动上下文与已校验的运行配置；两个依赖的连接检查共用 StartupTimeout。
//
// Returns a resource-owning service context or a wrapped error after closing any partial connections.
// 成功时返回负责管理资源的服务上下文；失败时会关闭已创建的连接并返回包装错误。
//
// Example:
//
//	service, err := svc.NewServiceContext(ctx, cfg)
//	if err != nil {
//		return err
//	}
//	defer service.Close()
//
// 示例：
//
//	service, err := svc.NewServiceContext(ctx, cfg)
//	if err != nil {
//		return err
//	}
//	defer service.Close()
func NewServiceContext(parent context.Context, cfg config.Config) (result *ServiceContext, initErr error) {
	if parent == nil {
		return nil, errors.New("startup context is required")
	}
	if err := cfg.Validate(); err != nil {
		return nil, fmt.Errorf("invalid service configuration: %w", err)
	}
	ctx, cancel := context.WithTimeout(parent, cfg.Server.StartupTimeout)
	defer cancel()

	telemetry, err := observability.New(ctx, cfg.Observability, version.Version)
	if err != nil {
		return nil, err
	}
	service := &ServiceContext{Observability: telemetry}
	defer func() {
		if initErr != nil {
			initErr = errors.Join(initErr, service.Close())
		}
	}()
	if err := service.openStorage(ctx, cfg); err != nil {
		return nil, err
	}
	if err := service.configureContent(ctx, cfg); err != nil {
		return nil, err
	}
	if cfg.Identity.Enabled {
		if err := service.configureIdentity(ctx, cfg); err != nil {
			return nil, err
		}
	}
	return service, nil
}
