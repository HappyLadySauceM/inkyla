package application

import (
	"context"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	security "github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
	"strings"
	"time"
)

func sessionResult(s domain.Session) Session {
	v := s.Snapshot()
	return Session{ID: string(v.ID), UserID: string(v.UserID), AuthTime: v.AuthTime, ExpiresAt: v.ExpiresAt, LastSeenAt: v.LastSeenAt, CSRFHash: string(v.CSRFHash)}
}

type sessionSeed struct {
	id, raw, csrf string
	now           time.Time
}

func prepareSession() (sessionSeed, error) {
	id, err := security.NewID()
	if err != nil {
		return sessionSeed{}, err
	}
	raw, err := randomSecret()
	if err != nil {
		return sessionSeed{}, err
	}
	csrf, err := randomSecret()
	return sessionSeed{id: id, raw: raw, csrf: csrf, now: time.Now().UTC()}, err
}

// issue applies admission and replacement inside the caller's transaction.
// issue 在调用方事务中执行会话准入和替换。
func (s *Service) issue(ctx context.Context, tx Transaction, a domain.Account, seed sessionSeed, oldID string) (AuthenticationResult, error) {
	if !a.CanAuthenticate() {
		return AuthenticationResult{}, domain.ErrInvalidCredentials
	}
	if oldID != "" {
		old, err := tx.Sessions.Session(ctx, oldID, true)
		if err != nil {
			return AuthenticationResult{}, err
		}
		if old.Snapshot().UserID != a.Snapshot().ID {
			return AuthenticationResult{}, domain.ErrInvalidToken
		}
		old.Revoke(seed.now)
		if err := tx.Sessions.SaveSession(ctx, old); err != nil {
			return AuthenticationResult{}, err
		}
	}
	current, err := tx.Sessions.ActiveSessions(ctx, string(a.Snapshot().ID), seed.now, s.idleTTL)
	if err != nil {
		return AuthenticationResult{}, err
	}
	states := make([]domain.SessionState, len(current))
	byID := map[domain.SessionID]domain.Session{}
	for i, v := range current {
		states[i] = v.Snapshot()
		byID[states[i].ID] = v
	}
	for _, id := range domain.SessionAdmissionPolicy(states) {
		v := byID[id]
		v.Revoke(seed.now)
		if err := tx.Sessions.SaveSession(ctx, v); err != nil {
			return AuthenticationResult{}, err
		}
	}
	v := a.Snapshot()
	session, err := domain.NewSession(domain.SessionState{ID: domain.SessionID(seed.id), UserID: v.ID, TokenHash: domain.Digest(digest(seed.raw)), CSRFHash: domain.Digest(digest(seed.csrf)), SecurityVersion: v.SecurityVersion, AuthTime: seed.now.Unix(), LastSeenAt: seed.now.Unix(), CreatedAt: seed.now.Unix(), ExpiresAt: seed.now.Add(s.maxTTL).Unix()}, seed.now)
	if err != nil {
		return AuthenticationResult{}, err
	}
	if err := tx.Sessions.InsertSession(ctx, session); err != nil {
		return AuthenticationResult{}, err
	}
	return AuthenticationResult{User: userResult(a), Session: sessionResult(session), SessionToken: seed.raw, CSRFToken: seed.csrf}, nil
}

func (s *Service) withSession(ctx context.Context, expected domain.Account, seed sessionSeed, oldID string, change func(*domain.Account) error) (AuthenticationResult, error) {
	var result AuthenticationResult
	err := s.deps.Work.Within(ctx, func(tx Transaction) error {
		a, err := tx.Accounts.Account(ctx, string(expected.Snapshot().ID), true)
		if err != nil {
			return err
		}
		v, x := a.Snapshot(), expected.Snapshot()
		if v.SecurityVersion != x.SecurityVersion || v.PasswordHash != x.PasswordHash || v.GitHubSubject != x.GitHubSubject || !a.CanAuthenticate() {
			return domain.ErrInvalidCredentials
		}
		if oldID != "" {
			old, err := tx.Sessions.Session(ctx, oldID, true)
			if err != nil {
				return err
			}
			if !old.IsCurrentFor(a, seed.now, s.idleTTL) {
				return domain.ErrInvalidToken
			}
		}
		if change != nil {
			if err := change(&a); err != nil {
				return err
			}
			if err := tx.Accounts.SaveAccount(ctx, a); err != nil {
				return err
			}
			if v.PasswordHash != a.Snapshot().PasswordHash {
				if err := tx.Tokens.InvalidateTokens(ctx, string(v.ID), domain.PasswordReset, seed.now); err != nil {
					return err
				}
			}
		}
		result, err = s.issue(ctx, tx, a, seed, oldID)
		return err
	})
	if err != nil {
		return AuthenticationResult{}, dependencyError("establish session", err)
	}
	return result, nil
}

func (s *Service) Authenticate(ctx context.Context, cookie string) (returnedUser User, returnedSession Session, retErr error) {
	ctx, finish := s.startTrace(ctx, "Authenticate")
	defer func() { finish(retErr) }()
	return s.authenticate(ctx, cookie, true)
}

// InspectSession checks current credentials without extending the idle lifetime of a stream.
// InspectSession 校验当前凭据，不因长连接延长闲置期限。
func (s *Service) InspectSession(ctx context.Context, cookie string) (User, Session, error) {
	return s.authenticate(ctx, cookie, false)
}
func (s *Service) authenticate(ctx context.Context, cookie string, renew bool) (User, Session, error) {
	if len(cookie) != secretLength || strings.Contains(cookie, ".") {
		return User{}, Session{}, domain.ErrInvalidToken
	}
	session, err := s.deps.Sessions.SessionByDigest(ctx, digest(cookie))
	if err != nil {
		return User{}, Session{}, tokenError(err)
	}
	a, err := s.deps.Accounts.Account(ctx, string(session.Snapshot().UserID), false)
	if err != nil {
		return User{}, Session{}, tokenError(err)
	}
	now := time.Now().UTC()
	if !session.IsCurrentFor(a, now, s.idleTTL) {
		return User{}, Session{}, domain.ErrInvalidToken
	}
	if renew && now.Sub(time.Unix(session.Snapshot().LastSeenAt, 0)) >= sessionRenewInterval {
		err = s.deps.Work.Within(ctx, func(tx Transaction) error {
			locked, err := tx.Accounts.Account(ctx, string(a.Snapshot().ID), true)
			if err != nil {
				return err
			}
			current, err := tx.Sessions.Session(ctx, string(session.Snapshot().ID), true)
			if err != nil {
				return err
			}
			if !current.IsCurrentFor(locked, now, s.idleTTL) {
				return domain.ErrInvalidToken
			}
			if err := current.Renew(now); err != nil {
				return err
			}
			if err := tx.Sessions.SaveSession(ctx, current); err != nil {
				return err
			}
			a, session = locked, current
			return nil
		})
		if err != nil {
			return User{}, Session{}, dependencyError("renew session", err)
		}
	}
	return userResult(a), sessionResult(session), nil
}

func (s *Service) Logout(ctx context.Context, in RevokeSessionCommand) (retErr error) {
	ctx, finish := s.startTrace(ctx, "Logout")
	defer func() { finish(retErr) }()
	userID, sessionID := in.UserID, in.SessionID
	if !domain.ValidID(userID) || !domain.ValidID(sessionID) {
		return domain.ErrInvalidToken
	}
	return dependencyError("revoke session", s.deps.Work.Within(ctx, func(tx Transaction) error {
		if _, err := tx.Accounts.Account(ctx, userID, true); err != nil {
			return err
		}
		v, err := tx.Sessions.Session(ctx, sessionID, true)
		if errors.Is(err, domain.ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		if string(v.Snapshot().UserID) != userID {
			return domain.ErrInvalidToken
		}
		v.Revoke(time.Now().UTC())
		return tx.Sessions.SaveSession(ctx, v)
	}))
}
func (s *Service) LogoutAll(ctx context.Context, userID string) (retErr error) {
	ctx, finish := s.startTrace(ctx, "LogoutAll")
	defer func() { finish(retErr) }()
	return dependencyError("revoke sessions", s.deps.Work.Within(ctx, func(tx Transaction) error {
		if _, err := tx.Accounts.Account(ctx, userID, true); err != nil {
			return err
		}
		now := time.Now().UTC()
		items, err := tx.Sessions.ActiveSessions(ctx, userID, now, s.idleTTL)
		if err != nil {
			return err
		}
		for _, v := range items {
			v.Revoke(now)
			if err := tx.Sessions.SaveSession(ctx, v); err != nil {
				return err
			}
		}
		return nil
	}))
}
func (s *Service) Sessions(ctx context.Context, userID string) (sessions []Session, retErr error) {
	ctx, finish := s.startTrace(ctx, "Sessions")
	defer func() { finish(retErr) }()
	items, err := s.deps.Sessions.ActiveSessions(ctx, userID, time.Now().UTC(), s.idleTTL)
	if err != nil {
		return nil, dependencyError("list sessions", err)
	}
	out := make([]Session, 0, len(items))
	for _, v := range items {
		out = append(out, sessionResult(v))
	}
	if s.deps.Security != nil && len(out) > 0 {
		ids := []string{}
		for _, r := range out {
			ids = append(ids, r.ID)
		}
		events, e := s.deps.Security.SessionEvents(ctx, ids)
		if e != nil {
			return nil, e
		}
		for i, r := range out {
			for _, ev := range events {
				if ev.SessionID == r.ID {
					out[i].IP = MaskedIP(ev.IP)
					out[i].Device = ev.Device
					break
				}
			}
		}
	}
	return out, nil
}

// previousSession resolves an optional cookie; only absence is ignored.
// previousSession 解析可选 Cookie，仅忽略会话不存在。
func (s *Service) previousSession(ctx context.Context, cookie string) (domain.Session, error) {
	if len(cookie) != secretLength {
		return domain.Session{}, nil
	}
	previous, err := s.deps.Sessions.SessionByDigest(ctx, digest(cookie))
	if errors.Is(err, domain.ErrNotFound) {
		return domain.Session{}, nil
	}
	return previous, dependencyError("lookup prior session", err)
}

// revokeCurrentSession reloads and revokes a live prior session while its account is locked.
// revokeCurrentSession 在账号已锁定时重新加载并撤销有效的旧会话。
func (s *Service) revokeCurrentSession(ctx context.Context, tx Transaction, account domain.Account, previous domain.Session, now time.Time) error {
	current, err := tx.Sessions.Session(ctx, string(previous.Snapshot().ID), true)
	if err != nil {
		return err
	}
	if !current.IsCurrentFor(account, now, s.idleTTL) {
		return nil
	}
	current.Revoke(now)
	return tx.Sessions.SaveSession(ctx, current)
}
