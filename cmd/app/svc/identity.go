package svc

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"github.com/HappyLadySauceM/inkyla/cmd/app/assembly"
	idapp "github.com/HappyLadySauceM/inkyla/internal/identity/application"
	idinfra "github.com/HappyLadySauceM/inkyla/internal/identity/infrastructure"
	notificationapp "github.com/HappyLadySauceM/inkyla/internal/notification/application"
	notificationcontracts "github.com/HappyLadySauceM/inkyla/internal/notification/contracts"
	notificationinfra "github.com/HappyLadySauceM/inkyla/internal/notification/infrastructure"
	orgapp "github.com/HappyLadySauceM/inkyla/internal/organization/application"
	orginfra "github.com/HappyLadySauceM/inkyla/internal/organization/infrastructure"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"time"
)

func (service *ServiceContext) configureIdentity(ctx context.Context, cfg config.Config) error {
	db, cache, telemetry := service.DB, service.Cache, service.Observability
	identityStore := idinfra.NewStore(db, cache)
	n := cfg.Notification
	payload, decodeErr := base64.StdEncoding.DecodeString(n.PayloadEncryptionKey)
	derivePayload := decodeErr != nil || len(payload) != 32
	if derivePayload && (n.Enabled || n.PayloadEncryptionKey != "") {
		return errors.New("invalid notification key")
	}
	mailStore := notificationinfra.NewStore(db)
	if !derivePayload {
		if err := mailStore.CheckQueuedKey(ctx, payload); err != nil {
			return err
		}
	}
	key, err := accessKey(cfg.Database, func() error {
		var encrypted string
		version, err := identityStore.LoadSetting(ctx, "oauth", &encrypted)
		if err != nil {
			return errors.New("cannot check OAuth settings before generating access key")
		}
		if version != 0 || encrypted != "" {
			return errors.New("restore original access encryption key for OAuth settings")
		}
		return mailStore.CheckAccessKeyCreation(ctx, derivePayload)
	})
	if err != nil {
		return fmt.Errorf("configure access encryption: %w", err)
	}
	m := &notificationinfra.MailManager{DB: db, Key: key, Timeout: n.SendTimeout, Relay: n.SMTPAllowUnauthenticated, Tracer: telemetry.ClientScope("smtp"), Initial: notificationcontracts.MailSettings{Enabled: n.Enabled, Recovery: n.Enabled, Host: n.SMTPHost, Port: n.SMTPPort, Username: n.SMTPUsername, Password: n.SMTPPassword, From: n.SMTPFrom}}
	if m.Timeout <= 0 {
		m.Timeout = 10 * time.Second
	}
	organizationStore := orginfra.NewStore(db)
	access := &idapp.AccessConfig{OwnerID: organizationStore.OwnerID, Key: key, Mail: m, Memory: cfg.Cache.Driver == "memory", Proxy: len(cfg.Server.TrustedProxies) > 0, Initial: idapp.Channel{ClientID: cfg.Identity.GitHubClientID, Secret: cfg.Identity.GitHubSecret}, Client: idinfra.OAuthClient, RegistrationOpen: func(ctx context.Context) (bool, error) {
		site, e := service.Content.Site(ctx)
		return !site.RegistrationClosed, e
	}}
	if derivePayload {
		derived := sha256.Sum256(append([]byte("notification-payload:"), key...))
		payload = derived[:]
	}
	outbox := notificationapp.NewTransactionalOutbox(notificationinfra.NewDeliveryWork(db))
	if n.WorkerCount <= 0 {
		n.WorkerCount = 2
	}
	if n.PollInterval <= 0 {
		n.PollInterval = time.Second
	}
	notificationService, err := notificationapp.NewService(outbox, m, payload, notificationapp.WorkerConfig{WorkerCount: n.WorkerCount, PollInterval: n.PollInterval, SendTimeout: m.Timeout}, assembly.NotificationObserver{Runtime: telemetry})
	if err != nil {
		return fmt.Errorf("configure notification services: %w", err)
	}
	service.Notification = notificationService
	var github idapp.GitHubProvider
	if cfg.Identity.GitHubClientID != "" {
		github = idinfra.NewGitHubClient(cfg.Identity.GitHubClientID, cfg.Identity.GitHubSecret, cfg.Identity.GitHubCallback, telemetry.HTTPTransport(nil))
	}
	identityService, err := idapp.New(idapp.Dependencies{Security: identityStore, State: cache, Access: access, Profiles: identityStore, Tracer: telemetry.Scope("identity"), Accounts: identityStore, Sessions: identityStore, Tokens: identityStore, Flows: identityStore, Work: assembly.NewIdentityWork(db, telemetry), Passwords: idinfra.NewPasswords(), EmailPreparer: configuredEmail{m, notificationService}, GitHub: github}, cfg.Identity.WebBaseURL, cfg.Identity.SessionIdleTTL, cfg.Identity.SessionMaxTTL)
	if err != nil {
		return fmt.Errorf("configure identity services: %w", err)
	}
	if _, err := identityService.AuthSettings(ctx); err != nil {
		return errors.New("cannot read OAuth settings: check original access encryption key and database")
	}
	if _, err := m.Settings(ctx); err != nil {
		return errors.New("cannot read SMTP settings: check original access encryption key and database")
	}
	if derivePayload {
		if err := mailStore.CheckQueuedKey(ctx, payload); err != nil {
			return err
		}
	}
	service.Identity, service.Organization = identityService, orgapp.New(organizationStore)
	service.ProDownloads = version.NewProClient(licensePath(cfg.Database), func() ([]byte, error) { return key, nil })
	service.configureAgent(cfg.Database)
	for _, factory := range extensionFactories {
		ext := factory(cfg.Database, key)
		if ext.ExtendPage != nil {
			service.Content.ExtendPage = ext.ExtendPage
		}
		if ext.AllowFeature != nil {
			service.Content.AllowFeature = ext.AllowFeature
			service.AI.AllowFeature = ext.AllowFeature
		}
		service.Extensions = append(service.Extensions, ext)
	}
	for _, factory := range instanceExtensions {
		service.Extensions = append(service.Extensions, factory(service))
	}
	return nil
}

// configuredEmail checks the current SMTP switch before creating tokens or queued mail.
// configuredEmail 在生成令牌或邮件入队前检查当前 SMTP 开关。
type configuredEmail struct {
	mail    *notificationinfra.MailManager
	service *notificationapp.Service
}

func (e configuredEmail) Prepare(ctx context.Context, command notificationcontracts.EmailCommand) (notificationcontracts.PreparedEmail, error) {
	if !e.mail.Enabled(ctx) {
		return notificationcontracts.PreparedEmail{}, idapp.ErrUnavailable
	}
	return e.service.Prepare(ctx, command)
}
