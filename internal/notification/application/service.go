// Package application coordinates notification composition and delivery.
// Package application 编排通知内容生成与投递。
package application

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"text/template"
	"time"

	"github.com/HappyLadySauceM/inkyla/internal/notification/domain"
	"github.com/HappyLadySauceM/inkyla/pkg/security/cryptoutil"
)

const (
	operationTimeout  = 5 * time.Second
	maxEmailBodyBytes = 64 << 10
	sweepInterval     = 30 * time.Second
)

var (
	// ErrInvalidConfiguration indicates missing dependencies or invalid worker limits.
	// ErrInvalidConfiguration 表示依赖缺失或 worker 限制无效。
	ErrInvalidConfiguration = errors.New("invalid notification configuration")
	// ErrUnavailable indicates a notification storage dependency failure.
	// ErrUnavailable 表示通知存储依赖失败。
	ErrUnavailable = errors.New("notification dependency unavailable")
	// ErrInvalidCommand indicates malformed recipient, timing, or template data.
	// ErrInvalidCommand 表示收件人、时间或模板数据无效。
	ErrInvalidCommand = domain.ErrInvalidEmailCommand
	// ErrUnknownTemplate indicates a template identifier outside the fixed allow-list.
	// ErrUnknownTemplate 表示模板标识不在固定白名单中。
	ErrUnknownTemplate = errors.New("unknown email template")
	// ErrUnsupportedExpiry indicates an expiry interval that cannot be stated exactly in the template.
	// ErrUnsupportedExpiry 表示邮件模板无法准确表达该有效期限。
	ErrUnsupportedExpiry = errors.New("unsupported email expiry interval")
	// ErrInvalidRenderedBody indicates an empty or oversized rendered template result.
	// ErrInvalidRenderedBody 表示模板渲染结果为空或超过允许大小。
	ErrInvalidRenderedBody = errors.New("invalid rendered email body")
)

type templateDefinition struct {
	subject   string
	body      *template.Template
	injectTTL bool
}

type Service struct {
	outbox       OutboxStore
	transport    EmailTransport
	crypto       *cryptoutil.Crypto
	templates    map[string]map[TemplateID]templateDefinition
	workerCount  int
	pollInterval time.Duration
	sendTimeout  time.Duration
	observer     WorkerObserver
}

// NewService validates dependencies and compiles the bundled templates for later delivery.
// NewService 校验依赖并编译内置模板，供后续投递使用。
func NewService(outbox OutboxStore, transport EmailTransport, encryptionKey []byte, workerConfig WorkerConfig, observer WorkerObserver) (*Service, error) {
	if outbox == nil || transport == nil || len(encryptionKey) != 32 || workerConfig.WorkerCount < 1 || workerConfig.WorkerCount > 32 || workerConfig.PollInterval < 100*time.Millisecond || workerConfig.PollInterval > 30*time.Second || workerConfig.SendTimeout < time.Second || workerConfig.SendTimeout > time.Minute {
		return nil, ErrInvalidConfiguration
	}
	templates, err := loadTemplates()
	if err != nil {
		return nil, fmt.Errorf("load notification templates: %w", err)
	}
	return &Service{
		outbox: outbox, transport: transport, crypto: cryptoutil.NewCrypto(encryptionKey), templates: templates,
		workerCount: workerConfig.WorkerCount, pollInterval: workerConfig.PollInterval, sendTimeout: workerConfig.SendTimeout, observer: observer,
	}, nil
}

// Prepare renders an allow-listed template and encrypts its body before the caller's database transaction.
// Prepare 在调用方开启数据库事务前渲染白名单模板并加密正文。
func (s *Service) Prepare(ctx context.Context, command EmailCommand) (result PreparedEmail, retErr error) {
	if s == nil || s.crypto == nil || ctx == nil {
		return PreparedEmail{}, ErrInvalidCommand
	}
	if observer, ok := s.observer.(interface {
		Start(context.Context, string) (context.Context, func(error))
	}); ok {
		var end func(error)
		ctx, end = observer.Start(ctx, "Prepare")
		defer func() { end(retErr) }()
	}
	if err := ctx.Err(); err != nil {
		return PreparedEmail{}, err
	}
	locale := command.Locale
	if locale == "" {
		locale = "en"
		if command.Template == "security-alert" {
			locale = "zh-CN"
		}
	}
	definition, ok := s.templates[locale][command.Template]
	if !ok {
		return PreparedEmail{}, ErrUnknownTemplate
	}
	if err := (domain.EmailCommand{Recipient: command.Recipient, Variables: command.Variables, AvailableAt: command.AvailableAt, ExpiresAt: command.ExpiresAt}).Validate(time.Now()); err != nil {
		return PreparedEmail{}, err
	}
	variables := command.Variables
	if definition.injectTTL {
		ttl, err := localizedTTL(locale, command.ExpiresAt.Sub(command.AvailableAt))
		if err != nil {
			return PreparedEmail{}, fmt.Errorf("format notification expiry: %w", err)
		}
		variables = make(map[string]string, len(command.Variables)+1)
		for key, value := range command.Variables {
			variables[key] = value
		}
		variables["ttl"] = ttl
	}
	var body bytes.Buffer
	if err := definition.body.Execute(&body, variables); err != nil {
		return PreparedEmail{}, fmt.Errorf("render notification template: %w", err)
	}
	if body.Len() == 0 || body.Len() > maxEmailBodyBytes {
		return PreparedEmail{}, ErrInvalidRenderedBody
	}
	ciphertext, err := s.crypto.Seal(body.String())
	if err != nil {
		return PreparedEmail{}, fmt.Errorf("encrypt notification body: %w", err)
	}
	id, err := cryptoutil.NewID()
	if err != nil {
		return PreparedEmail{}, err
	}
	return PreparedEmail{ID: id, Recipient: command.Recipient, Subject: definition.subject, Ciphertext: ciphertext, AvailableAt: command.AvailableAt.UTC(), ExpiresAt: command.ExpiresAt.UTC()}, nil
}

// Run polls the transactional outbox until cancellation and waits for all in-flight deliveries before returning.
// Run 持续轮询事务发件箱直到收到取消信号，并在返回前等待已启动的投递任务结束。
func (s *Service) Run(ctx context.Context, log *slog.Logger) {
	if s == nil || s.outbox == nil || s.transport == nil || ctx == nil {
		return
	}
	if log == nil {
		log = slog.Default()
	}
	slots := make(chan struct{}, s.workerCount)
	var workers sync.WaitGroup
	sweeperDone := make(chan struct{})
	go func() {
		defer close(sweeperDone)
		s.sweepLoop(ctx, log)
	}()
	defer func() {
		workers.Wait()
		<-sweeperDone
	}()
	for {
		select {
		case slots <- struct{}{}:
		case <-ctx.Done():
			workers.Wait()
			return
		}
		if gate, ok := s.transport.(interface{ Enabled(context.Context) bool }); ok && !gate.Enabled(ctx) {
			<-slots
			if !wait(ctx, s.pollInterval) {
				workers.Wait()
				return
			}
			continue
		}
		claimStarted := time.Now()
		message, err := s.outbox.Claim(ctx)
		if err != nil {
			<-slots
			if ctx.Err() != nil {
				workers.Wait()
				return
			}
			log.ErrorContext(ctx, "email outbox claim failed", "error_type", fmt.Sprintf("%T", err))
			if !wait(ctx, s.pollInterval) {
				workers.Wait()
				return
			}
			continue
		}
		if message == nil {
			<-slots
			if !wait(ctx, s.pollInterval) {
				workers.Wait()
				return
			}
			continue
		}
		elapsed := time.Since(claimStarted)
		message.LeaseRemaining -= elapsed
		message.ExpiresIn -= elapsed
		workers.Add(1)
		go func(message OutboxMessage) {
			defer workers.Done()
			defer func() { <-slots }()
			s.deliver(ctx, log, message)
		}(*message)
	}
}

func (s *Service) deliver(ctx context.Context, log *slog.Logger, message OutboxMessage) {
	log = log.With("attempt", message.Attempts)
	var deliveryErr error
	if observer, ok := s.observer.(DeliveryTracer); ok {
		var end func(error)
		ctx, end = observer.StartDelivery(ctx, message)
		defer func() { end(deliveryErr) }()
	}
	if err := ctx.Err(); err != nil {
		deliveryErr = err
		s.retry(ctx, log, message, err)
		return
	}
	sendTimeout := s.sendTimeout
	if message.LeaseRemaining < sendTimeout {
		sendTimeout = message.LeaseRemaining
	}
	if message.ExpiresIn < sendTimeout {
		sendTimeout = message.ExpiresIn
	}
	if sendTimeout <= 0 {
		deliveryErr = context.DeadlineExceeded
		s.recordDelivery(ctx, DeliveryFailed)
		s.retry(ctx, log, message, context.DeadlineExceeded)
		return
	}
	sendCtx, cancel := context.WithTimeout(ctx, sendTimeout)
	body, err := s.crypto.Open(message.Ciphertext)
	if err == nil {
		err = s.transport.Send(sendCtx, message.Recipient, message.Subject, body)
	}
	cancel()
	if err != nil {
		deliveryErr = err
		s.recordDelivery(ctx, DeliveryFailed)
		s.retry(ctx, log, message, err)
		return
	}
	s.recordDelivery(ctx, DeliverySucceeded)
	stateCtx, stateCancel := context.WithTimeout(context.WithoutCancel(ctx), operationTimeout)
	err = s.outbox.Complete(stateCtx, message.ID, message.Attempts)
	stateCancel()
	if err != nil {
		deliveryErr = err
		if errors.Is(err, domain.ErrLeaseLost) {
			logOutboxError(log, ctx, slog.LevelDebug, "email outbox lease lost before completion", message.ID, err)
			return
		}
		logOutboxError(log, ctx, slog.LevelError, "email accepted but outbox acknowledgement failed", message.ID, err)
	}
}

func (s *Service) retry(ctx context.Context, log *slog.Logger, message OutboxMessage, cause error) {
	retryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), operationTimeout)
	result, err := s.outbox.Retry(retryCtx, message.ID, message.Attempts, domain.RetryDelay(message.Attempts))
	cancel()
	if err != nil {
		if errors.Is(err, domain.ErrLeaseLost) {
			logOutboxError(log, ctx, slog.LevelDebug, "email outbox lease lost before retry", message.ID, err)
			return
		}
		logOutboxError(log, ctx, slog.LevelError, "email outbox retry update failed", message.ID, err)
		return
	}
	if result == RetryTerminal && s.observer != nil {
		s.observer.RecordTerminalFailures(ctx, 1)
	}
	logOutboxError(log, ctx, slog.LevelError, "email delivery failed", message.ID, cause)
}

func (s *Service) sweepLoop(ctx context.Context, log *slog.Logger) {
	ticker := time.NewTicker(sweepInterval)
	defer ticker.Stop()
	s.refreshOutboxStats(ctx, log)
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.sweepOnce(ctx, log)
		}
	}
}

// sweepOnce expires bounded batches, counts terminal transitions, and refreshes operational metrics.
// sweepOnce 清理有界批次、统计终态转换，并刷新运行指标。
func (s *Service) sweepOnce(ctx context.Context, log *slog.Logger) {
	sweepCtx, cancel := context.WithTimeout(ctx, operationTimeout)
	count, err := s.outbox.Sweep(sweepCtx, MaxSweepBatch)
	cancel()
	if err != nil && ctx.Err() == nil {
		log.ErrorContext(ctx, "email outbox cleanup failed", "error_type", fmt.Sprintf("%T", err))
	} else if count > 0 {
		log.InfoContext(ctx, "expired email outbox rows cleared", "count", count)
		if s.observer != nil {
			s.observer.RecordTerminalFailures(ctx, uint64(count))
		}
	}
	if ctx.Err() == nil {
		s.refreshOutboxStats(ctx, log)
	}
}

func (s *Service) refreshOutboxStats(ctx context.Context, log *slog.Logger) {
	statsCtx, cancel := context.WithTimeout(ctx, operationTimeout)
	stats, err := s.outbox.Stats(statsCtx)
	cancel()
	if err != nil {
		if s.observer != nil {
			s.observer.RecordOutboxStatsFailure(ctx)
		}
		if ctx.Err() == nil {
			logOutboxError(log, ctx, slog.LevelError, "email outbox metrics refresh failed", "", err)
		}
		return
	}
	if s.observer != nil {
		s.observer.RecordOutboxStats(ctx, stats, time.Now().UTC())
	}
}

func (s *Service) recordDelivery(ctx context.Context, outcome DeliveryOutcome) {
	if s.observer != nil {
		s.observer.RecordDelivery(ctx, outcome)
	}
}

func logOutboxError(log *slog.Logger, ctx context.Context, level slog.Level, message, id string, err error) {
	if log == nil || err == nil {
		return
	}
	attrs := make([]any, 0, 5)
	if id != "" {
		attrs = append(attrs, "message_id", id)
	}
	attrs = append(attrs, "error_type", fmt.Sprintf("%T", err))
	switch {
	case errors.Is(err, domain.ErrLeaseLost):
		attrs = append(attrs, "error_sentinel", domain.ErrLeaseLost.Error())
	case errors.Is(err, context.DeadlineExceeded):
		attrs = append(attrs, "error_sentinel", context.DeadlineExceeded.Error())
	case errors.Is(err, context.Canceled):
		attrs = append(attrs, "error_sentinel", context.Canceled.Error())
	}
	log.Log(ctx, level, message, attrs...)
}

// loadTemplates validates every language before the service starts accepting commands.
// loadTemplates 在服务接收命令前校验所有语言的邮件主题、正文和变量。
func loadTemplates() (map[string]map[TemplateID]templateDefinition, error) {
	var messages map[string]map[TemplateID]struct{ Subject, Body string }
	if err := json.Unmarshal(templateMessages, &messages); err != nil {
		return nil, err
	}
	result := make(map[string]map[TemplateID]templateDefinition, len(messages))
	for locale, catalog := range messages {
		templates := make(map[TemplateID]templateDefinition)
		for _, id := range []TemplateID{TemplateEmailVerification, TemplatePasswordReset, "security-alert"} {
			msg := catalog[id]
			timed := id != "security-alert"
			if strings.TrimSpace(msg.Subject) == "" || strings.ContainsAny(msg.Subject, "\r\n") || strings.Count(msg.Body, "{{.action_url}}") != 1 || strings.Contains(msg.Body, "{{.ttl}}") != timed {
				return nil, fmt.Errorf("invalid email template %s/%s", locale, id)
			}
			parsed, err := template.New(string(id)).Option("missingkey=error").Parse(msg.Body)
			if err != nil {
				return nil, err
			}
			variables := map[string]string{"action_url": "https://example.invalid/action"}
			if timed {
				variables["ttl"] = "30 min"
			}
			var smoke bytes.Buffer
			if err = parsed.Execute(&smoke, variables); err != nil {
				return nil, fmt.Errorf("verify %s/%s: %w", locale, id, err)
			}
			templates[id] = templateDefinition{subject: msg.Subject, body: parsed, injectTTL: timed}
		}
		result[locale] = templates
	}
	return result, nil
}

// localizedTTL uses exact minute counts and abbreviated units outside English.
// localizedTTL 在非英语邮件中使用精确分钟数和简写单位。
func localizedTTL(locale string, duration time.Duration) (string, error) {
	if locale == "en" {
		return formatTTL(duration)
	}
	if duration <= 0 || duration%time.Minute != 0 {
		return "", ErrUnsupportedExpiry
	}
	unit := " min"
	switch locale {
	case "zh-CN":
		unit = " 分钟"
	case "zh-TW":
		unit = " 分鐘"
	case "ko":
		unit = "분"
	case "ja":
		unit = "分"
	case "ru":
		unit = " мин"
	case "de":
		unit = " Min."
	}
	return fmt.Sprintf("%d%s", duration/time.Minute, unit), nil
}

// formatTTL renders a positive whole-minute duration without rounding away part of the expiry window.
// Parameters contain the exact expiry interval. Returns a natural English duration or ErrUnsupportedExpiry when it cannot be represented exactly in whole minutes.
// formatTTL 将正的整分钟时长转换为自然文案，且不会把过期窗口的小数部分向下取整。
// 参数为精确有效时长；返回英文自然时长，无法精确表示为整分钟时返回 ErrUnsupportedExpiry。
func formatTTL(duration time.Duration) (string, error) {
	if duration <= 0 || duration%time.Minute != 0 {
		return "", ErrUnsupportedExpiry
	}
	minutes := int64(duration / time.Minute)
	hours, remainingMinutes := minutes/60, minutes%60
	if hours == 0 {
		return pluralize(minutes, "minute"), nil
	}
	if remainingMinutes == 0 {
		return pluralize(hours, "hour"), nil
	}
	return pluralize(hours, "hour") + " and " + pluralize(remainingMinutes, "minute"), nil
}

// pluralize formats one duration unit with the matching English singular or plural form.
// Parameters are a non-negative unit count and its singular English name. Returns the formatted count and unit.
// pluralize 根据数量生成英文单数或复数单位文案。
// 参数为非负数量和英文单数单位名；返回格式化后的数量与单位。
func pluralize(value int64, unit string) string {
	if value == 1 {
		return fmt.Sprintf("%d %s", value, unit)
	}
	return fmt.Sprintf("%d %ss", value, unit)
}

func wait(ctx context.Context, duration time.Duration) bool {
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

//go:embed templates/messages.json
var templateMessages []byte
