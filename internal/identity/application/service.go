package application

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	"strings"
	"time"
)

const (
	// OAuthLogin starts account authentication.
	// OAuthLogin 发起账号认证。
	OAuthLogin = "login"
	// OAuthLink binds an external credential.
	// OAuthLink 绑定外部凭据。
	OAuthLink = "link"
	// OAuthReauthenticate renews recent authentication.
	// OAuthReauthenticate 更新近期认证。
	OAuthReauthenticate  = "reauthenticate"
	secretLength         = 43
	maxActionTokenLength = 128
	maxOAuthCodeLength   = 2048
	oauthScope           = "read:user user:email"
	// OAuthFlowTTL bounds authorization state and its browser cookie.
	// OAuthFlowTTL 限制授权状态及其浏览器 Cookie 的有效期。
	OAuthFlowTTL         = 10 * time.Minute
	recentAuthWindow     = 10 * time.Minute
	sessionRenewInterval = time.Minute
	verificationTTL      = 24 * time.Hour
	passwordResetTTL     = 30 * time.Minute
)

type Service struct {
	provider        string
	providerVersion int64
	deps            Dependencies
	webURL          string
	idleTTL, maxTTL time.Duration
}

// New creates a service whose writes are coordinated by an explicit unit of work.
// New 创建由显式工作单元协调写入的服务。
func New(deps Dependencies, webURL string, idle, max time.Duration) (*Service, error) {
	if deps.Accounts == nil || deps.Sessions == nil || deps.Tokens == nil || deps.Flows == nil || deps.Work == nil || deps.Passwords == nil || deps.EmailPreparer == nil || idle < time.Second || max < idle {
		return nil, errors.New("invalid identity dependencies")
	}
	return &Service{deps: deps, webURL: strings.TrimRight(webURL, "/"), idleTTL: idle, maxTTL: max}, nil
}
func userResult(a domain.Account) User {
	v := a.Snapshot()
	return User{ID: string(v.ID), Username: v.Username, Email: string(v.Email), DisplayName: v.DisplayName, Status: string(v.Status), EmailVerifiedAt: v.VerifiedAt, SecurityVersion: v.SecurityVersion, MustChangePassword: v.MustChangePassword}
}

// SetUsername assigns or replaces the optional sign-in username under optimistic concurrency.
// The security version advances so existing sessions re-authenticate; the username never touches
// credentials and duplicate names are rejected by the global unique index.
// SetUsername 在乐观并发下设置或替换可选的用户名。安全版本递增使既有会话重新认证；
// 用户名不触碰凭据，重复名称由全局唯一索引拒绝。
func (s *Service) SetUsername(ctx context.Context, in SetUsernameCommand) (returnedUser User, retErr error) {
	ctx, finish := s.startTrace(ctx, "SetUsername")
	defer func() { finish(retErr) }()
	if !domain.ValidID(in.UserID) {
		return User{}, domain.ErrNotFound
	}
	if _, err := domain.ValidateChosenUsername(in.Username); err != nil {
		return User{}, err
	}
	var result User
	err := s.deps.Work.Within(ctx, func(tx Transaction) error {
		a, err := tx.Accounts.Account(ctx, in.UserID, true)
		if err != nil {
			return err
		}
		if err := a.ChangeUsername(in.ExpectedVersion, in.Username); err != nil {
			return err
		}
		if err := tx.Accounts.SaveAccount(ctx, a); err != nil {
			return err
		}
		result = userResult(a)
		if tx.Audit == nil {
			return nil
		}
		return tx.Audit.Record(ctx, AuditRecord{ActorID: in.UserID, Action: "identity.username.changed", TargetID: in.UserID})
	})
	if err != nil {
		return User{}, err
	}
	return result, nil
}

func (s *Service) Me(ctx context.Context, id string) (returnedUser User, retErr error) {
	ctx, finish := s.startTrace(ctx, "Me")
	defer func() { finish(retErr) }()
	a, err := s.deps.Accounts.Account(ctx, id, false)
	if err != nil {
		return User{}, dependencyError("load account", err)
	}
	return userResult(a), nil
}

func recentAuthentication(authTime int64, now time.Time) bool {
	at := time.Unix(authTime, 0)
	return authTime > 0 && !at.After(now) && now.Sub(at) <= recentAuthWindow
}

func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

// dependencyError hides infrastructure details while preserving safe domain outcomes.
// dependencyError 隐藏基础设施错误细节，同时保留可安全映射的领域结果。
func dependencyError(operation string, err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	for _, safe := range []error{
		domain.ErrInvalidToken,
		domain.ErrInvalidCredentials,
		domain.ErrInvalidEmail,
		domain.ErrInvalidPassword,
		domain.ErrInvalidDisplayName,
		domain.ErrCommonPassword,
		domain.ErrConflict,
		domain.ErrNotFound,
		domain.ErrAccountLinkRequired,
		domain.ErrUnavailable,
		domain.ErrGitHubUnavailable,
		domain.ErrGitHubEmailMissing,
		domain.ErrReauthenticationRequired,
	} {
		if errors.Is(err, safe) {
			return err
		}
	}
	return fmt.Errorf("%w: %s", domain.ErrUnavailable, operation)
}

func randomSecret() (string, error) {
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b[:]), nil
}

// startTrace keeps instrumentation optional for isolated application tests.
// startTrace 使独立应用测试可不装配观测实现。
func (s *Service) startTrace(ctx context.Context, op string) (context.Context, func(error)) {
	if s.deps.Tracer == nil {
		return ctx, func(error) {}
	}
	return s.deps.Tracer.Start(ctx, op)
}

func (s *Service) Rename(ctx context.Context, userID, name string) error {
	return s.deps.Work.Within(ctx, func(tx Transaction) error {
		a, err := tx.Accounts.Account(ctx, userID, true)
		if err != nil {
			return err
		}
		if err = a.Rename(name); err != nil {
			return err
		}
		return tx.Accounts.SaveAccount(ctx, a)
	})
}
