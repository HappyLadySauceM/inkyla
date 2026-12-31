package application

import (
	"context"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	"time"
)

func (s *Service) ResetPassword(ctx context.Context, in ResetPasswordCommand) (retErr error) {
	ctx, finish := s.startTrace(ctx, "ResetPassword")
	defer func() { finish(retErr) }()
	token, password := in.Token, in.Password
	if token == "" || len(token) > maxActionTokenLength {
		return domain.ErrInvalidToken
	}
	if err := domain.ValidatePassword(password); err != nil {
		return err
	}
	hash, err := s.deps.Passwords.Hash(ctx, password)
	if err != nil {
		return err
	}
	lookup, err := s.deps.Tokens.Token(ctx, digest(token), false)
	if err != nil {
		return tokenError(err)
	}
	v := lookup.Snapshot()
	if v.Purpose != domain.PasswordReset {
		return domain.ErrInvalidToken
	}
	err = s.deps.Work.Within(ctx, func(tx Transaction) error {
		a, err := tx.Accounts.Account(ctx, string(v.UserID), true)
		if err != nil {
			return tokenError(err)
		}
		t, err := tx.Tokens.Token(ctx, digest(token), true)
		if err != nil {
			return tokenError(err)
		}
		now := time.Now().UTC()
		if err := t.Consume(domain.PasswordReset, now); err != nil {
			return err
		}
		if err := a.ResetPassword(hash); err != nil {
			return err
		}
		if err := tx.Accounts.SaveAccount(ctx, a); err != nil {
			return err
		}
		if err := tx.Tokens.SaveToken(ctx, t); err != nil {
			return err
		}
		return tx.Tokens.InvalidateTokens(ctx, string(v.UserID), domain.PasswordReset, now)
	})
	if err == nil && s.deps.Security != nil {
		s.Track(ctx, in.Source, SecurityEvent{UserID: string(v.UserID), Kind: "password", Detail: "reset"})
	}
	return dependencyError("reset password", err)
}

func (s *Service) ChangePassword(ctx context.Context, cmd ChangePasswordCommand) (authenticationResult AuthenticationResult, retErr error) {
	ctx, finish := s.startTrace(ctx, "ChangePassword")
	defer func() { finish(retErr) }()
	if !domain.ValidID(cmd.UserID) {
		return AuthenticationResult{}, domain.ErrInvalidToken
	}
	if err := domain.ValidatePassword(cmd.NewPassword); err != nil {
		return AuthenticationResult{}, err
	}
	a, err := s.deps.Accounts.Account(ctx, cmd.UserID, false)
	if err != nil {
		return AuthenticationResult{}, dependencyError("load credential", err)
	}
	valid, err := s.checkPassword(ctx, cmd.Source, a, cmd.UserID, cmd.CurrentPassword)
	if err != nil {
		return AuthenticationResult{}, err
	}
	if !valid {
		return AuthenticationResult{}, domain.ErrInvalidCredentials
	}
	hash, err := s.deps.Passwords.Hash(ctx, cmd.NewPassword)
	if err != nil {
		return AuthenticationResult{}, err
	}
	seed, err := prepareSession()
	if err != nil {
		return AuthenticationResult{}, err
	}
	v := a.Snapshot()
	return s.withSession(ctx, a, seed, "", func(locked *domain.Account) error {
		return locked.ChangePassword(v.SecurityVersion, v.PasswordHash, hash)
	})
}
func (s *Service) Reauthenticate(ctx context.Context, in ReauthenticateCommand) (authenticationResult AuthenticationResult, retErr error) {
	ctx, finish := s.startTrace(ctx, "Reauthenticate")
	defer func() { finish(retErr) }()
	userID, sessionID, password := in.UserID, in.SessionID, in.Password
	if !domain.ValidID(userID) || !domain.ValidID(sessionID) {
		return AuthenticationResult{}, domain.ErrInvalidToken
	}
	a, err := s.deps.Accounts.Account(ctx, userID, false)
	if err != nil {
		return AuthenticationResult{}, dependencyError("load reauthentication account", err)
	}
	ok, err := s.checkPassword(ctx, in.Source, a, userID, password)
	if err != nil {
		return AuthenticationResult{}, err
	}
	if !ok {
		return AuthenticationResult{}, domain.ErrInvalidCredentials
	}
	seed, err := prepareSession()
	if err != nil {
		return AuthenticationResult{}, err
	}
	return s.withSession(ctx, a, seed, sessionID, nil)
}
