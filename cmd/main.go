// Package main starts the inkyla HTTP API.
// Package main 启动 inkyla HTTP API。
package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"github.com/HappyLadySauceM/inkyla/cmd/app"
)

// @title       inkyla API
// @version     1.0
// @description inkyla versioned REST API.
// @description inkyla 版本化 REST API。
// @BasePath    /
// @schemes     http https
// @securityDefinitions.apikey SessionCookie
// @in header
// @name Cookie
// @description Send the host-only __Host-kc_session cookie.
// @securityDefinitions.apikey MCPBearer
// @in header
// @name Authorization
// @description Bearer token issued by the site owner.
func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := app.NewRootCommand().ExecuteContext(ctx); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}
}
