package application

import (
	"context"
	"github.com/HappyLadySauceM/inkyla/internal/content/domain"
	media "github.com/HappyLadySauceM/inkyla/internal/media/contracts"
)

// Site returns public display settings without member or credential data.
// Site 返回公开展示设置，不包含成员或凭据数据。
func (s *Service) Site(ctx context.Context) (Site, error) { return s.public.Site(ctx) }

// SaveSite permits only the active organization owner to update settings.
// SaveSite 只允许活跃的组织所有者更新设置。
func (s *Service) SaveSite(ctx context.Context, actor, org string, in Site) error {
	if len(in.SocialLinks) > 24 {
		return ErrInvalid
	}
	for _, link := range in.SocialLinks {
		if !domain.ValidSocial(link.Platform, link.Label, link.URL) {
			return ErrInvalid
		}
	}
	if len(in.FooterLinks) > 41 || !domain.ValidSitePages(in.FoundedOn, in.IcpNumber, in.PoliceNumber, in.Copyright, "", "") {
		return ErrInvalid
	}
	if err := in.validateLinks(); err != nil {
		return err
	}
	if err := domain.ValidateSite(in.Title, in.Description); err != nil {
		return err
	}
	return s.work.Within(ctx, func(tx Transaction) error {
		role, err := membership(ctx, tx, org, actor)
		if err != nil {
			return err
		}
		if role != "owner" {
			return ErrForbidden
		}
		if in.BrandColor == "" {
			in.BrandColor = "#2563eb"
		}
		if in.Theme == "" {
			in.Theme = "system"
		}
		if err = domain.ValidateAppearance(in.LogoAssetID, in.BrandColor, in.Theme, in.SEOTitle, in.SEODescription, in.ShareImageAssetID, in.HomeBackgroundID()); err != nil {
			return err
		}
		current, err := tx.Articles.Site(ctx)
		if err != nil {
			return err
		}
		if in.HomeBackgroundAssetID == nil {
			in.HomeBackgroundAssetID = current.HomeBackgroundAssetID
		}
		if in.HomeMotion == nil {
			in.HomeMotion = current.HomeMotion
		} else if !in.HomeMotion.valid() {
			return ErrInvalid
		} else if in.HomeMotion.RequiresAdvancedChange(current.HomeMotion) && !s.allows("motion.advanced") {
			return ErrFeature
		}
		if in.HomeAnimations == nil {
			in.HomeAnimations = current.HomeAnimations
		}
		if in.Sidebar == nil {
			in.Sidebar = current.Sidebar
		}
		if in.Discovery == nil {
			in.Discovery = current.Discovery
		}
		if in.Discovery == nil {
			in.Discovery = &Discovery{}
		}
		if !in.Discovery.valid() {
			return ErrInvalid
		}
		for _, id := range in.bindings() {
			st, e := tx.Articles.PageState(ctx, org, id, true)
			if e != nil {
				return e
			}
			if st.PublishedRevision == 0 && !current.bound(id) {
				return ErrInvalid
			}
		}
		if in.Version < 1 || in.Version != current.Version {
			return ErrConflict
		}
		if err := domain.ValidateProfile(in.Avatar, in.Nickname, in.Bio, in.Slogan, in.Subtitle, in.Announcement, in.Github, in.Website); err != nil {
			return err
		}
		ids, err := sidebarImages(in.Sidebar)
		if err != nil {
			return err
		}
		if in.Avatar != "" {
			ids = append(ids, in.Avatar)
		}
		if in.Icon != "" {
			ids = append(ids, in.Icon)
		}
		if in.LogoAssetID != "" {
			ids = append(ids, in.LogoAssetID)
		}
		if id := in.HomeBackgroundID(); id != "" {
			ids = append(ids, id)
		}
		if in.ShareImageAssetID != "" {
			ids = append(ids, in.ShareImageAssetID)
		}
		if err = tx.Media.Replace(ctx, media.ReferenceSet{OrganizationID: org, ActorID: actor, Kind: "site", ConsumerID: "1", Slot: "appearance", AssetIDs: ids, Public: true, RequireImage: true}); err != nil {
			return err
		}
		if err = current.IdentifyLinks(Site{}); err != nil {
			return err
		}
		if err = in.IdentifyLinks(current); err != nil {
			return err
		}
		if err = tx.Articles.SaveSite(ctx, in); err != nil {
			return err
		}
		if err = tx.Articles.SiteLabels(ctx, org, current, in, false); err != nil {
			return err
		}
		return tx.Audit.Record(ctx, AuditRecord{org, actor, "content.site.updated", "1"})
	})
}
