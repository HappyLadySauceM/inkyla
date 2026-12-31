package app

import (
	"fmt"
	"net/http"
	"sync"
)

type updateProgress struct {
	id, phase        string
	downloaded, size int64
}

type maintenanceGate struct {
	progress updateProgress
	mu       sync.Mutex
	open     bool
	active   sync.WaitGroup
	handler  http.Handler
}

func (g *maintenanceGate) report(p updateProgress) {
	g.mu.Lock()
	g.progress = p
	g.mu.Unlock()
}

func (g *maintenanceGate) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	g.mu.Lock()
	// The API stops during backup. Expose only transient progress for a known job, never the journal or its result.
	// 备份时 API 暂停，仅向持有任务 ID 的请求提供临时进度，日志及最终结果仍需后台鉴权。
	p := g.progress
	if p.id != "" && r.Method == http.MethodGet && r.URL.Path == "/api/v1/admin/updates" && r.Header.Get("X-Inkyla-Job") == p.id {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Inkyla-Update-Phase", p.phase)
		if p.size > 0 {
			w.Header().Set("X-Inkyla-Download", fmt.Sprintf("%d/%d", p.downloaded, p.size))
		}
	}
	if !g.open && r.URL.Path != "/livez" {
		g.mu.Unlock()
		w.Header().Set("Retry-After", "5")
		w.Header().Set("Cache-Control", "no-store")
		http.Error(w, "系统升级维护中，请稍后重试", 503)
		return
	}
	if r.URL.Path != "/livez" {
		g.active.Add(1)
		defer g.active.Done()
	}
	g.mu.Unlock()
	g.handler.ServeHTTP(w, r)
}
func (g *maintenanceGate) set(open bool) { g.mu.Lock(); g.open = open; g.mu.Unlock() }
