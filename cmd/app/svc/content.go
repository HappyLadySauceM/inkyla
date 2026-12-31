package svc

import (
	"context"
	"fmt"
	"github.com/HappyLadySauceM/inkyla/cmd/app/assembly"
	content "github.com/HappyLadySauceM/inkyla/internal/content/application"
	contentinfra "github.com/HappyLadySauceM/inkyla/internal/content/infrastructure"
	mediaapp "github.com/HappyLadySauceM/inkyla/internal/media/application"
	mediainfra "github.com/HappyLadySauceM/inkyla/internal/media/infrastructure"
	orgapp "github.com/HappyLadySauceM/inkyla/internal/organization/application"
	orginfra "github.com/HappyLadySauceM/inkyla/internal/organization/infrastructure"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
)

func (service *ServiceContext) configureContent(ctx context.Context, cfg config.Config) error {
	db := service.DB
	var err error
	if err := orgapp.ValidateDeployment(ctx, orginfra.NewStore(db)); err != nil {
		return fmt.Errorf("validate organization deployment: %w", err)
	}
	service.Content = content.New(assembly.NewContentWork(db), contentinfra.NewStore(db))
	if cfg.Media.Driver == "local" {
		bytes, openErr := mediainfra.NewLocalBytes(cfg.Media.LocalRoot)
		if openErr != nil {
			return openErr
		}
		service.mediaBytes = bytes
	} else {
		bytes, openErr := mediainfra.NewS3Bytes(ctx, mediainfra.S3Options{Endpoint: cfg.Media.S3Endpoint, Bucket: cfg.Media.S3Bucket, Region: cfg.Media.S3Region, AccessKey: cfg.Media.S3AccessKey, SecretKey: cfg.Media.S3SecretKey, Secure: cfg.Media.S3Secure})
		if openErr != nil {
			return openErr
		}
		service.mediaBytes = bytes
	}
	service.Media, err = mediaapp.New(assembly.NewMediaWork(db), service.mediaBytes, mediaapp.Limits{MaxFileBytes: cfg.Media.MaxFileBytes, QuotaBytes: cfg.Media.QuotaBytes, UploadTimeout: cfg.Media.UploadTimeout})
	if err != nil {
		return err
	}
	return nil
}
