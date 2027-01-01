package application

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	security "github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
	"strings"
	"time"
)

func (s *Service) BeginGitHub(ctx context.Context, in BeginGitHubCommand) (authorizationURL string, browserToken string, retErr error) {
	ctx, finish := s.startTrace(ctx, "BeginGitHub")
	defer func() { finish(retErr) }()
	intent, userID, sessionID, authTime := in.Intent, in.UserID, in.SessionID, in.AuthTime
	if s.deps.GitHub == nil {
		return "", "", domain.ErrGitHubUnavailable
	}
	if intent != OAuthLogin && intent != OAuthLink && intent != OAuthReauthenticate {
		return "", "", domain.ErrInvalidToken
	}
	if intent != OAuthLogin && (userID == "" || sessionID == "") {
		return "", "", domain.ErrInvalidToken
	}
	if intent == OAuthLink && !recentAuthentication(authTime, time.Now().UTC()) {
		return "", "", domain.ErrReauthenticationRequired
	}
	state, err := randomSecret()
	if err != nil {
		return "", "", err
	}
	verifier, err := randomSecret()
	if err != nil {
		return "", "", err
	}
	browser, err := randomSecret()
	if err != nil {
		return "", "", err
	}
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])
	flow := OAuthFlow{Provider: s.provider, Version: s.providerVersion, Intent: intent, UserID: userID, SessionID: sessionID, Verifier: verifier, BrowserHash: digest(browser), ExpiresAt: time.Now().UTC().Add(OAuthFlowTTL).Unix()}
	if err := s.deps.Flows.SaveOAuthFlow(ctx, digest(state), flow); err != nil {
		return "", "", dependencyError("save GitHub authorization flow", err)
	}
	url, err := s.deps.GitHub.AuthorizationURL(state, challenge)
	if err != nil {
		return "", "", domain.ErrGitHubUnavailable
	}
	return url, browser, nil
}

func (s *Service) CompleteGitHub(ctx context.Context, in CompleteGitHubCommand) (authenticationResult AuthenticationResult, retErr error) {
	ctx, finish := s.startTrace(ctx, "CompleteGitHub")
	defer func() { finish(retErr) }()
	flow, err := s.consumeGitHubFlow(ctx, in)
	if err != nil {
		return AuthenticationResult{}, err
	}
	profile, err := s.exchangeGitHubProfile(ctx, in, flow)
	if err != nil {
		return AuthenticationResult{}, err
	}
	seed, err := prepareSession()
	if err != nil {
		return AuthenticationResult{}, err
	}
	if flow.Intent != OAuthLogin {
		return s.completeBoundGitHub(ctx, in, flow, profile, seed)
	}
	return s.completeGitHubLogin(ctx, in, profile, seed)
}

// consumeGitHubFlow validates and consumes the browser-bound authorization once.
// consumeGitHubFlow 校验并单次消费绑定浏览器的授权流程。
func (s *Service) consumeGitHubFlow(ctx context.Context, in CompleteGitHubCommand) (OAuthFlow, error) {
	code, state, browser := in.Code, in.State, in.Browser
	if s.deps.GitHub == nil {
		return OAuthFlow{}, domain.ErrGitHubUnavailable
	}
	if code == "" || len(code) > maxOAuthCodeLength || len(state) != secretLength || len(browser) != secretLength {
		return OAuthFlow{}, domain.ErrInvalidToken
	}
	flow, err := s.deps.Flows.ConsumeOAuthFlow(ctx, digest(state))
	if err != nil {
		return OAuthFlow{}, dependencyError("consume OAuth flow", err)
	}
	if flow.Provider != s.provider || flow.Version != s.providerVersion || flow.ExpiresAt <= time.Now().Unix() || subtle.ConstantTimeCompare([]byte(flow.BrowserHash), []byte(digest(browser))) != 1 || (flow.Intent != OAuthLogin && flow.Intent != OAuthLink && flow.Intent != OAuthReauthenticate) {
		return OAuthFlow{}, domain.ErrInvalidToken
	}
	return flow, nil
}

func (s *Service) exchangeGitHubProfile(ctx context.Context, in CompleteGitHubCommand, flow OAuthFlow) (GitHubProfile, error) {
	p, err := s.deps.GitHub.Exchange(ctx, in.Code, flow.Verifier, oauthScope)
	if err != nil {
		return GitHubProfile{}, dependencyError("exchange GitHub profile", err)
	}
	if p.Subject == "" {
		return GitHubProfile{}, domain.ErrGitHubEmailMissing
	}
	if p.EmailVerified {
		p.Email, err = domain.NormalizeEmail(p.Email)
		if err != nil {
			p.EmailVerified = false
			p.Email = ""
		}
	} else {
		p.Email = ""
	}
	return p, nil
}

func (s *Service) completeBoundGitHub(ctx context.Context, in CompleteGitHubCommand, flow OAuthFlow, p GitHubProfile, seed sessionSeed) (AuthenticationResult, error) {
	u, current, err := s.Authenticate(ctx, in.Cookie)
	if err != nil {
		return AuthenticationResult{}, tokenError(err)
	}
	if u.ID != flow.UserID || current.ID != flow.SessionID {
		return AuthenticationResult{}, domain.ErrInvalidToken
	}
	a, err := s.deps.Accounts.Account(ctx, u.ID, false)
	if err != nil {
		return AuthenticationResult{}, err
	}
	if flow.Intent == OAuthLink {
		if !recentAuthentication(current.AuthTime, time.Now()) {
			return AuthenticationResult{}, domain.ErrReauthenticationRequired
		}
		return s.withSession(ctx, a, seed, current.ID, func(v *domain.Account) error {
			return v.BindExternal(domain.ExternalCredential(s.platform(), p.Subject, p.Email))
		})
	}
	if a.Snapshot().Subject(s.platform()) != p.Subject {
		return AuthenticationResult{}, domain.ErrInvalidToken
	}
	return s.withSession(ctx, a, seed, current.ID, nil)
}

func (s *Service) completeGitHubLogin(ctx context.Context, in CompleteGitHubCommand, p GitHubProfile, seed sessionSeed) (AuthenticationResult, error) {
	a, err := s.deps.Accounts.AccountByExternal(ctx, s.platform(), p.Subject)
	if err == nil {
		return s.loginSession(ctx, a, seed, in.Cookie)
	}
	if !errors.Is(err, domain.ErrNotFound) {
		return AuthenticationResult{}, dependencyError("lookup external account", err)
	}
	if s.provider != "" {
		open, e := s.deps.Access.RegistrationOpen(ctx)
		if e != nil || !open {
			return AuthenticationResult{}, ErrConflict
		}
	} else if !p.EmailVerified {
		return AuthenticationResult{}, domain.ErrGitHubEmailMissing
	}
	return s.registerGitHubAccount(ctx, p, seed, in)
}

// registerGitHubAccount commits account creation and prior-session replacement together.
// registerGitHubAccount 将账号创建与旧会话替换一同提交。
func (s *Service) registerGitHubAccount(ctx context.Context, p GitHubProfile, seed sessionSeed, in CompleteGitHubCommand) (AuthenticationResult, error) {
	id, err := security.NewID()
	if err != nil {
		return AuthenticationResult{}, err
	}
	name := strings.TrimSpace(p.Name)
	if domain.ValidateDisplayName(name) != nil {
		name = p.Email
	}
	var a domain.Account
	if s.provider == "" {
		a, err = domain.NewAccount(domain.AccountID(id), domain.Email(p.Email), "", name, "", p.Subject, p.Email, false, seed.now)
	} else {
		username := "reader-" + strings.ReplaceAll(id, "-", "")[:14]
		name = strings.TrimSpace(p.Name)
		if domain.ValidateDisplayName(name) != nil || len([]rune(name)) > 32 {
			name = username
		}
		v := domain.AccountState{ID: domain.AccountID(id), Username: username, DisplayName: name, ReaderRegistration: true, Status: domain.AccountActive, SecurityVersion: 1}
		if p.Email != "" {
			n := seed.now.Unix()
			v.VerifiedAt = &n
			v.Email = domain.Email(p.Email)
		}
		if s.provider == "github" {
			v.GitHubSubject = p.Subject
			v.GitHubEmail = p.Email
		} else {
			v.Others[0] = domain.ExternalCredential(s.provider, p.Subject, p.Email)
		}
		a, err = domain.RestoreAccount(v)
	}
	if err != nil {
		return AuthenticationResult{}, err
	}
	previous, err := s.previousSession(ctx, in.Cookie)
	if err != nil {
		return AuthenticationResult{}, err
	}
	var result AuthenticationResult
	err = s.deps.Work.Within(ctx, func(tx Transaction) error {
		var previousAccount domain.Account
		if previous.Snapshot().ID != "" {
			var err error
			previousAccount, err = tx.Accounts.Account(ctx, string(previous.Snapshot().UserID), true)
			if err != nil {
				return err
			}
		}
		if p.Email != "" {
			if err := tx.Accounts.LockEmail(ctx, p.Email); err != nil {
				return err
			}
			if _, err := tx.Accounts.AccountByEmail(ctx, p.Email); err == nil {
				return domain.ErrAccountLinkRequired
			} else if !errors.Is(err, domain.ErrNotFound) {
				return err
			}
		}
		if err := tx.Accounts.InsertAccount(ctx, a); err != nil {
			return err
		}
		if previous.Snapshot().ID != "" {
			if err := s.revokeCurrentSession(ctx, tx, previousAccount, previous, seed.now); err != nil {
				return err
			}
		}
		result, err = s.issue(ctx, tx, a, seed, "")
		return err
	})
	if err != nil {
		return AuthenticationResult{}, dependencyError("register external account", err)
	}
	return result, nil
}

func EncodeFlow(v OAuthFlow) (string, error) { b, err := json.Marshal(v); return string(b), err }
func DecodeFlow(v string) (OAuthFlow, error) {
	var f OAuthFlow
	err := json.Unmarshal([]byte(v), &f)
	return f, err
}
