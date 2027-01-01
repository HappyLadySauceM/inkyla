package application

import (
	"context"
	"errors"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	notification "github.com/HappyLadySauceM/inkyla/internal/notification/contracts"
	security "github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
	"net/url"
	"strings"
	"time"
)

func (s *Service) Register(ctx context.Context, email string) (retErr error) {
	ctx, finish := s.startTrace(ctx, "Register")
	defer func() { finish(retErr) }()
	return s.requestToken(ctx, email, "", domain.EmailVerification)
}
func (s *Service) ResendVerification(ctx context.Context, email string) (retErr error) {
	ctx, finish := s.startTrace(ctx, "ResendVerification")
	defer func() { finish(retErr) }()
	return s.Register(ctx, email)
}

type RequestPasswordResetCommand struct {
	Email, Locale string
}

func (s *Service) RequestPasswordReset(ctx context.Context, cmd RequestPasswordResetCommand) (retErr error) {
	ctx, finish := s.startTrace(ctx, "RequestPasswordReset")
	defer func() { finish(retErr) }()
	return s.requestToken(ctx, cmd.Email, cmd.Locale, domain.PasswordReset)
}
func (s *Service) requestToken(ctx context.Context, email, locale string, purpose domain.TokenPurpose) error {
	normalized, err := domain.NewEmail(email)
	if err != nil {
		if purpose == domain.PasswordReset {
			return nil
		}
		return err
	}
	var account domain.Account
	a, err := s.deps.Accounts.AccountByEmail(ctx, string(normalized))
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return dependencyError("lookup account", err)
	}
	if purpose == domain.EmailVerification && err == nil {
		return nil
	}
	if purpose == domain.PasswordReset {
		if normalized == domain.BootstrapEmail || err != nil || !a.CanAuthenticate() || a.Snapshot().VerifiedAt == nil {
			return nil
		}
		account = a
	}
	raw, err := randomSecret()
	if err != nil {
		return err
	}
	id, err := security.NewID()
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	expiry := now.Add(verificationTTL)
	template := notification.TemplateEmailVerification
	path := "/verify-email"
	if purpose == domain.PasswordReset {
		expiry = now.Add(passwordResetTTL)
		template = notification.TemplatePasswordReset
		path = "/reset-password"
	}
	mail, err := s.deps.EmailPreparer.Prepare(ctx, notification.EmailCommand{Locale: locale, Template: template, Recipient: string(normalized), Variables: map[string]string{"action_url": s.webURL + path + "?token=" + url.QueryEscape(raw)}, AvailableAt: now, ExpiresAt: expiry})
	if err != nil {
		return dependencyError("prepare email", err)
	}
	err = s.deps.Work.Within(ctx, func(tx Transaction) error {
		if purpose == domain.PasswordReset {
			locked, err := tx.Accounts.Account(ctx, string(account.Snapshot().ID), true)
			if err != nil {
				return err
			}
			if !locked.CanAuthenticate() || locked.Snapshot().VerifiedAt == nil || locked.Snapshot().Email != normalized {
				return nil
			}
			account = locked
		} else {
			if err := tx.Accounts.LockEmail(ctx, string(normalized)); err != nil {
				return err
			}
			if _, err := tx.Accounts.AccountByEmail(ctx, string(normalized)); err == nil {
				return nil
			} else if !errors.Is(err, domain.ErrNotFound) {
				return err
			}
		}
		if purpose == domain.PasswordReset {
			if err := tx.Tokens.InvalidateTokens(ctx, string(account.Snapshot().ID), purpose, now); err != nil {
				return err
			}
		}
		token, err := domain.NewToken(domain.TokenState{ID: domain.TokenID(id), UserID: account.Snapshot().ID, Email: normalized, Purpose: purpose, Hash: domain.Digest(digest(raw)), ExpiresAt: expiry.Unix()}, now)
		if err != nil {
			return err
		}
		if err := tx.Tokens.InsertToken(ctx, token); err != nil {
			return err
		}
		return tx.Emails.Enqueue(ctx, mail)
	})
	return dependencyError("queue operation email", err)
}
func (s *Service) ConfirmRegistration(ctx context.Context, in ConfirmRegistrationCommand) (returnedUser User, retErr error) {
	ctx, finish := s.startTrace(ctx, "ConfirmRegistration")
	defer func() { finish(retErr) }()
	token, password, name := in.Token, in.Password, in.DisplayName
	if token == "" || len(token) > maxActionTokenLength {
		return User{}, domain.ErrInvalidToken
	}
	if err := domain.ValidatePassword(password); err != nil {
		return User{}, err
	}
	name = strings.TrimSpace(name)
	if err := domain.ValidateDisplayName(name); err != nil {
		return User{}, err
	}
	hash, err := s.deps.Passwords.Hash(ctx, password)
	if err != nil {
		return User{}, err
	}
	id, err := security.NewID()
	if err != nil {
		return User{}, err
	}
	lookup, err := s.deps.Tokens.Token(ctx, digest(token), false)
	if err != nil {
		return User{}, tokenError(err)
	}
	var result User
	err = s.deps.Work.Within(ctx, func(tx Transaction) error {
		if err := tx.Accounts.LockEmail(ctx, string(lookup.Snapshot().Email)); err != nil {
			return err
		}
		t, err := tx.Tokens.Token(ctx, digest(token), true)
		if err != nil {
			return tokenError(err)
		}
		now := time.Now().UTC()
		if err := t.Consume(domain.EmailVerification, now); err != nil {
			return err
		}
		a, err := domain.NewAccount(domain.AccountID(id), t.Snapshot().Email, "", name, hash, "", "", false, now)
		if err != nil {
			return err
		}
		if err := tx.Accounts.InsertAccount(ctx, a); err != nil {
			return err
		}
		if err := tx.Tokens.SaveToken(ctx, t); err != nil {
			return err
		}
		if err := tx.Tokens.InvalidateTokens(ctx, string(t.Snapshot().Email), domain.EmailVerification, now); err != nil {
			return err
		}
		result = userResult(a)
		return nil
	})
	if err != nil {
		return User{}, dependencyError("confirm registration", err)
	}
	return result, nil
}
func tokenError(err error) error {
	if errors.Is(err, domain.ErrNotFound) {
		return domain.ErrInvalidToken
	}
	return dependencyError("token lookup", err)
}

// RegisterReader does not provision any organization membership.
// RegisterReader 不为读者创建组织成员关系。
func (s *Service) RegisterReader(ctx context.Context, username, email, password string) error {
	initialized, err := s.deps.Accounts.HasAccounts(ctx)
	if err != nil || !initialized {
		return ErrUnavailable
	}
	address, err := domain.NewEmail(email)
	if err != nil {
		return err
	}
	if _, err = domain.ValidateChosenUsername(username); err != nil {
		return err
	}
	if err = domain.ValidatePassword(password); err != nil {
		return err
	}
	hash, err := s.deps.Passwords.Hash(ctx, password)
	if err != nil {
		return err
	}
	id, err := security.NewID()
	if err != nil {
		return err
	}
	a, err := domain.NewReader(domain.AccountID(id), address, username, hash)
	if err != nil {
		return err
	}
	return s.deps.Work.Within(ctx, func(tx Transaction) error {
		if err := tx.Accounts.LockEmail(ctx, string(address)); err != nil {
			return err
		}
		return tx.Accounts.InsertAccount(ctx, a)
	})
}
