package application

import (
	"context"
	"crypto/subtle"
	"github.com/HappyLadySauceM/inkyla/internal/identity/domain"
	"time"
)

func (s *Service) VerifyCSRF(session Session, token string) bool {
	return len(token) == secretLength && len(session.CSRFHash) == 64 && subtle.ConstantTimeCompare([]byte(session.CSRFHash), []byte(digest(token))) == 1
}
func (s *Service) IssueAnonymousCSRF() (string, error) { return randomSecret() }
func (s *Service) RotateCSRF(ctx context.Context, result Session) (token string, retErr error) {
	ctx, finish := s.startTrace(ctx, "RotateCSRF")
	defer func() { finish(retErr) }()
	raw, err := randomSecret()
	if err != nil {
		return "", err
	}
	err = s.deps.Work.Within(ctx, func(tx Transaction) error {
		a, err := tx.Accounts.Account(ctx, result.UserID, true)
		if err != nil {
			return err
		}
		v, err := tx.Sessions.Session(ctx, result.ID, true)
		if err != nil {
			return err
		}
		if !v.IsCurrentFor(a, time.Now().UTC(), s.idleTTL) {
			return domain.ErrInvalidToken
		}
		if err := v.RotateCSRF(domain.Digest(digest(raw))); err != nil {
			return err
		}
		return tx.Sessions.SaveSession(ctx, v)
	})
	if err != nil {
		return "", dependencyError("rotate CSRF", err)
	}
	return raw, nil
}
