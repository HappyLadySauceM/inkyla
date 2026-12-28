package agent

import (
	"context"

	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/gin-gonic/gin"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// ExtensionV1 binds optional, statically linked handlers to one running instance.
// ExtensionV1 将可选的静态编译处理器绑定到单个运行实例。
type ExtensionV1 struct {
	ExtendPage   content.PageExtension
	PageHelp     func() string
	AllowFeature func(string) bool
	Public       func(*gin.RouterGroup)
	Admin        func(*gin.RouterGroup)
	Tools        func(ToolRegistry)
	Run          func(context.Context)
}

// ToolRegistry keeps token checks and auditing inside the server.
// ToolRegistry 让令牌校验和审计逻辑统一由服务端执行。
type ToolRegistry struct {
	server *mcp.Server
	caller *access
}

// RegisterTool adds a typed tool for callers with the required scope.
// RegisterTool 只向具有指定权限的调用方注册类型化工具。
func RegisterTool[I any](registry ToolRegistry, scope, name, description string, handle func(context.Context, I) (any, error)) {
	add(registry.server, registry.caller, scope, name, description, handle)
}
