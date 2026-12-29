package system

import (
	"errors"
	"net/http"
	"sync"

	"github.com/HappyLadySauceM/inkyla/cmd/app/middleware"
	v1 "github.com/HappyLadySauceM/inkyla/cmd/app/types/api/v1"
	"github.com/HappyLadySauceM/inkyla/cmd/app/types/common"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"github.com/gin-gonic/gin"
)

type proUpgrade struct {
	checker *version.Checker
	client  *version.ProClient
	mu      sync.Mutex
}

// RegisterProUpgrade adds the edition switch to the owner-only, CSRF-protected update group.
// RegisterProUpgrade 在站主专属且具有 CSRF 防护的更新路由组中注册换版接口。
func RegisterProUpgrade(group *gin.RouterGroup, checker *version.Checker, client *version.ProClient) {
	h := &proUpgrade{checker: checker, client: client}
	group.GET("/pro", h.status)
	group.POST("/pro", h.install)
}

func (h *proUpgrade) inspect(c *gin.Context) (v1.ProUpgradeStatus, error) {
	status := v1.ProUpgradeStatus{Configured: h.client != nil, Supported: h.checker.SupportsProSwitch(), Version: h.checker.Status().Current.Version}
	if h.client != nil {
		bound, err := h.client.Bound()
		if err != nil {
			return status, err
		}
		status.Bound = bound
	}
	if reply, err := version.Control(c.Request.Context(), version.Request{}); err == nil {
		status.Managed = true
		status.Supported = status.Supported && reply.ProReady
		status.Busy = len(reply.Jobs) > 0 && reply.Jobs[0].Finished == nil
	}
	return status, nil
}

// @Summary 查看同版 Pro 升级条件
// @Tags system
// @Security SessionCookie
// @Success 200 {object} common.BaseResponse{data=v1.ProUpgradeStatus}
// @Router /api/v1/admin/updates/pro [get]
func (h *proUpgrade) status(c *gin.Context) {
	status, err := h.inspect(c)
	if err != nil {
		common.Fail(c, common.NewUnavailable("无法读取授权绑定，请检查站点密钥和文件权限", nil))
		return
	}
	common.Success(c, status)
}

// @Summary 激活并切换至同版本 Pro
// @Tags system
// @Security SessionCookie
// @Accept json
// @Param X-CSRF-Token header string true "CSRF token"
// @Param request body v1.ProUpgradeRequest true "首次激活提交激活码，已绑定可提交空对象重试"
// @Success 202 {object} common.BaseResponse{data=v1.UpdateJobResponse}
// @Failure 409 {object} common.BaseResponse
// @Router /api/v1/admin/updates/pro [post]
func (h *proUpgrade) install(c *gin.Context) {
	principal, ok := middleware.RequirePrincipal(c)
	if !ok {
		return
	}
	var input v1.ProUpgradeRequest
	if !common.DecodeBoundedJSON(c, &input, 512) {
		return
	}
	if !h.mu.TryLock() {
		common.Fail(c, common.NewConflict("已有换版请求正在处理", nil))
		return
	}
	defer h.mu.Unlock()
	status, err := h.inspect(c)
	if err != nil || !status.Supported || !status.Managed || !status.Configured || status.Busy {
		common.Fail(c, common.NewConflict("当前部署暂不支持换版或已有更新任务，请刷新后查看", nil))
		return
	}
	ctx := c.Request.Context()
	target, err := h.checker.PreparePro(ctx, h.client, input.ActivationCode)
	if err != nil {
		switch {
		case errors.Is(err, version.ErrProCode):
			common.Fail(c, common.NewBadRequest("激活码无效，请使用 KC- 开头的一次性激活码，不要填写授权编号", nil))
		case errors.Is(err, version.ErrProInactive):
			common.Fail(c, common.NewBadRequest("授权当前不可用，请检查生效时间、有效期和暂停状态", nil))
		case errors.Is(err, version.ErrNoProAccess):
			common.Fail(c, common.NewBadRequest("当前绑定未获 Pro 下载权限，请在授权中心检查权益和绑定状态", nil))
		case errors.Is(err, version.ErrProConflict):
			common.Fail(c, common.NewConflict("激活码已过期、已使用或站点已有绑定，请检查绑定状态后重试", nil))
		case errors.Is(err, version.ErrProManifest):
			common.Fail(c, common.NewUnavailable("Pro 安装清单校验未通过，已停止升级", nil))
		case errors.Is(err, version.ErrProBinding):
			common.Fail(c, common.NewUnavailable("无法保存站点授权，请检查站点密钥和文件权限", nil))
		default:
			common.Fail(c, common.NewUnavailable("暂时无法完成激活或取得同版 Pro 安装包，请稍后重试", nil))
		}
		return
	}
	reply, err := version.Control(ctx, version.Request{Target: target, Actor: principal.UserID})
	if err != nil {
		common.Fail(c, common.NewUnavailable("已保留授权绑定，请查看更新任务后重试", nil))
		return
	}
	if reply.Conflict || len(reply.Jobs) == 0 {
		common.Fail(c, common.NewConflict("升级服务未接受换版请求，已保留授权绑定", nil))
		return
	}
	common.Response(c, http.StatusAccepted, "accepted", jobResponse(reply.Jobs[0]))
}
