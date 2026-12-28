package content

import (
	"strconv"

	v1 "github.com/HappyLadySauceM/inkyla/cmd/app/types/api/v1"
	"github.com/HappyLadySauceM/inkyla/cmd/app/types/common"
	"github.com/HappyLadySauceM/inkyla/internal/content/application"
	"github.com/gin-gonic/gin"
)

func languageRoutes(public, admin *gin.RouterGroup, s *application.Service) {
	read := func(c *gin.Context) {
		l, e := s.Languages(c.Request.Context())
		common.Result(c, fail, v1.Languages(l), e)
	}
	public.GET("/languages", read)
	if admin == nil {
		return
	}
	owner := func(c *gin.Context) application.PageOwner {
		return application.PageOwner{Org: c.GetString("site"), Actor: actor(c)}
	}
	admin.GET("/languages", read)
	admin.GET("/translation-labels", func(c *gin.Context) {
		rows, e := s.Labels(c.Request.Context(), owner(c))
		common.Result(c, fail, common.MapSlice(rows, func(l application.Label) v1.TranslationLabel {
			return v1.TranslationLabel{Kind: l.Kind, ID: l.ResourceID, Title: l.Title, Revision: l.Revision, SourceLocale: l.SourceLocale}
		}), e)
	})
	admin.PUT("/languages", func(c *gin.Context) {
		var l v1.Languages
		if !common.DecodeJSON(c, &l) {
			return
		}
		if err := s.SaveLanguages(c.Request.Context(), owner(c), application.Languages(l)); err != nil {
			fail(c, err)
			return
		}
		read(c)
	})
	key := func(c *gin.Context) application.TranslationKey {
		return application.TranslationKey{Kind: c.Param("kind"), ID: c.Param("id"), Locale: c.Param("locale")}
	}
	const path = "/translations/:kind/:id/:locale"
	admin.GET(path, func(c *gin.Context) {
		rev, err := strconv.ParseInt(c.DefaultQuery("revision", "0"), 10, 64)
		if err != nil {
			fail(c, application.ErrInvalid)
			return
		}
		v, e := s.Translation(c.Request.Context(), owner(c), key(c), rev)
		common.Result(c, fail, translationResponse(v), e)
	})
	admin.PUT(path, func(c *gin.Context) {
		var in v1.TranslationRequest
		if !common.DecodeBoundedJSON(c, &in, 1<<20) {
			return
		}
		v, e := s.ChangeTranslation(c.Request.Context(), owner(c), application.TranslationChange{TranslationKey: key(c), TranslationText: application.TranslationText(in.TranslationText), Action: in.Action, Revision: in.ExpectedRevision, Version: in.ExpectedVersion, SourceRevision: in.SourceRevision})
		common.Result(c, fail, translationResponse(v), e)
	})
}
func translationResponse(v application.TranslationView) v1.TranslationResponse {
	return v1.TranslationResponse{TranslationText: v1.TranslationText(v.TranslationText), Revision: v.Revision, PublishedRevision: v.PublishedRevision, Version: v.Version, SourceRevision: v.SourceRevision, SourceLocale: v.SourceLocale, SourceFormat: v.SourceFormat, FirstPublishedAt: v.FirstPublishedAt}
}

// @Summary 公开站点语言
// @Tags content
// @Success 200 {object} common.BaseResponse{data=v1.Languages}
// @Router /api/v1/blog/languages [get]
func publicLanguagesContract() {}

// @Summary 读取站点语言
// @Tags content
// @Security SessionCookie
// @Success 200 {object} common.BaseResponse{data=v1.Languages}
// @Router /api/v1/admin/languages [get]
func languagesContract() {}

// @Summary 更改站点语言
// @Tags content
// @Security SessionCookie
// @Accept json
// @Param request body v1.Languages true "语言和预期版本"
// @Success 200 {object} common.BaseResponse{data=v1.Languages}
// @Router /api/v1/admin/languages [put]
func saveLanguagesContract() {}

// @Summary 读取译文修订
// @Tags content
// @Security SessionCookie
// @Param kind path string true "article、page、site、navigation、categories 或 tags"
// @Param id path string true "原文 ID"
// @Param locale path string true "目标语言"
// @Param revision query int false "历史修订"
// @Success 200 {object} common.BaseResponse{data=v1.TranslationResponse}
// @Router /api/v1/admin/translations/{kind}/{id}/{locale} [get]
func translationContract() {}

// @Summary 保存、发布或撤回译文
// @Tags content
// @Security SessionCookie
// @Accept json
// @Param kind path string true "article、page、site、navigation、categories 或 tags"
// @Param id path string true "原文 ID"
// @Param locale path string true "目标语言"
// @Param request body v1.TranslationRequest true "操作和预期版本"
// @Success 200 {object} common.BaseResponse{data=v1.TranslationResponse}
// @Router /api/v1/admin/translations/{kind}/{id}/{locale} [put]
func saveTranslationContract() {}

// @Summary 读取已公开的站点文案与分类标签
// @Tags content
// @Security SessionCookie
// @Success 200 {object} common.BaseResponse{data=[]v1.TranslationLabel}
// @Router /api/v1/admin/translation-labels [get]
func translationLabelsContract() {}
