package application

import (
	"context"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	"sort"
	"strings"
)

func (s *Service) Login(ctx context.Context, cmd LoginCommand) (authenticationResult AuthenticationResult, retErr error) {
	ctx, finish := s.startTrace(ctx, "Login")
	defer func() { finish(retErr) }()
	identifier := strings.TrimSpace(cmd.Identifier)
	var (
		a   domain.Account
		err error
	)
	if strings.Contains(identifier, "@") {
		var email string
		if email, err = domain.NormalizeEmail(identifier); err != nil {
			return AuthenticationResult{}, domain.ErrInvalidCredentials
		}
		a, err = s.deps.Accounts.AccountByEmail(ctx, email)
	} else {
		var username string
		if username, err = domain.NormalizeUsername(identifier); err != nil {
			return AuthenticationResult{}, domain.ErrInvalidCredentials
		}
		a, err = s.deps.Accounts.AccountByUsername(ctx, username)
	}
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return AuthenticationResult{}, dependencyError("lookup login", err)
	}
	valid, err := s.checkPassword(ctx, cmd.Source, a, identifier, cmd.Password)
	if err != nil {
		return AuthenticationResult{}, err
	}
	if !valid || !a.CanAuthenticate() {
		return AuthenticationResult{}, domain.ErrInvalidCredentials
	}
	seed, err := prepareSession()
	if err != nil {
		return AuthenticationResult{}, err
	}
	return s.loginSession(ctx, a, seed, cmd.PreviousCookie)
}

// loginSession keeps browser session replacement in the application transaction.
// loginSession 将浏览器会话替换保留在应用事务内。
func (s *Service) loginSession(ctx context.Context, a domain.Account, seed sessionSeed, cookie string) (AuthenticationResult, error) {
	previous, err := s.previousSession(ctx, cookie)
	if err != nil {
		return AuthenticationResult{}, err
	}
	if previous.Snapshot().ID == "" {
		return s.withSession(ctx, a, seed, "", nil)
	}
	return s.replaceLoginSession(ctx, a, previous, seed)
}

// replaceLoginSession locks both accounts in ID order and commits replacement atomically.
// replaceLoginSession 按 ID 顺序锁定两个账号，并原子提交登录会话替换。
func (s *Service) replaceLoginSession(ctx context.Context, expected domain.Account, previous domain.Session, seed sessionSeed) (AuthenticationResult, error) {
	var result AuthenticationResult
	err := s.deps.Work.Within(ctx, func(tx Transaction) error {
		ids := []string{string(expected.Snapshot().ID)}
		if previous.Snapshot().UserID != expected.Snapshot().ID {
			ids = append(ids, string(previous.Snapshot().UserID))
		}
		sort.Strings(ids)
		accounts := make(map[domain.AccountID]domain.Account, len(ids))
		for _, id := range ids {
			a, err := tx.Accounts.Account(ctx, id, true)
			if err != nil {
				return err
			}
			accounts[a.Snapshot().ID] = a
		}
		a := accounts[expected.Snapshot().ID]
		v, x := a.Snapshot(), expected.Snapshot()
		if !a.CanAuthenticate() || v.SecurityVersion != x.SecurityVersion || v.PasswordHash != x.PasswordHash {
			return domain.ErrInvalidCredentials
		}
		if err := s.revokeCurrentSession(ctx, tx, accounts[previous.Snapshot().UserID], previous, seed.now); err != nil {
			return err
		}
		var issueErr error
		result, issueErr = s.issue(ctx, tx, a, seed, "")
		return issueErr
	})
	if err != nil {
		return AuthenticationResult{}, dependencyError("replace login session", err)
	}
	return result, nil
}
