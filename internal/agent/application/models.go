package application

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"strings"
)

// Model is safe to list. References remain stable when a provider changes.
// Model 只包含可列出的配置，切换服务商不改变引用。
type Model struct {
	ID     string
	Name   string
	URL    string
	Model  string
	Input  int
	Output int
	Effort string
}

// Persist the catalog and endpoint-bound ciphertext in the same versioned row.
// 目录和与地址绑定的密文共用版本控制，兼容旧版单密钥。
type modelCatalog struct {
	Extension string `json:"Extension,omitempty"`
	Legacy    string
	Entries   []savedModel
}
type savedModel struct {
	Model
	Sealed string
}

const modelPrefix = "@model/"

func catalog(raw string) (modelCatalog, error) {
	if !strings.HasPrefix(raw, "{") {
		return modelCatalog{Legacy: raw}, nil
	}
	var v modelCatalog
	if json.Unmarshal([]byte(raw), &v) != nil {
		return v, Unavailable
	}
	return v, nil
}
func (v modelCatalog) encode() (string, error) {
	if len(v.Entries) == 0 && v.Extension == "" {
		return v.Legacy, nil
	}
	raw, err := json.Marshal(v)
	return string(raw), err
}
func (v modelCatalog) index(id string) int {
	for i, m := range v.Entries {
		if m.ID == id {
			return i
		}
	}
	return -1
}
func (v modelCatalog) valid(id string, enabled bool) bool {
	if strings.HasPrefix(id, modelPrefix) {
		return v.index(id) >= 0
	}
	return !enabled || v.Legacy != "" && strings.TrimSpace(id) != ""
}

// SaveModel updates only the catalog, never unrelated feature settings.
// SaveModel 只修改模型库，不覆盖功能设置。
func (s *Service) SaveModel(ctx context.Context, version int64, m Model, key string, remove bool) error {
	c, raw, err := s.store.Load(ctx)
	if err != nil {
		return err
	}
	if c.Version != version {
		return Conflict
	}
	v, err := catalog(raw)
	if err != nil {
		return err
	}
	i := v.index(m.ID)
	if m.ID != "" && i < 0 {
		return Invalid
	}
	if remove {
		if i < 0 || c.SummaryModel == m.ID || c.ChatModel == m.ID || s.ModelInUse != nil && s.ModelInUse(ctx, m.ID) {
			return Invalid
		}
		v.Entries = append(v.Entries[:i], v.Entries[i+1:]...)
	} else {
		m.Name = strings.TrimSpace(m.Name)
		m.Model = strings.TrimSpace(m.Model)
		if !s.provider.Ready() || m.Name == "" || len(m.Name) > 160 || m.Model == "" || len(m.Model) > 200 || strings.ContainsAny(m.Name+m.Model+key, "\n\r\x00") || strings.TrimSpace(key) != key || len(key) > 4096 || !validLimits(m.Input, m.Output, m.Effort) || s.provider.Validate(m.URL) != nil {
			return Invalid
		}
		for _, existing := range v.Entries {
			if existing.ID != m.ID && strings.EqualFold(existing.Name, m.Name) {
				return Invalid
			}
		}
		var sealed string
		switch {
		case key != "":
			sealed, err = s.provider.Seal(m.URL, key)
			if err != nil {
				return err
			}
		case i >= 0 && m.URL == v.Entries[i].URL:
			sealed = v.Entries[i].Sealed
		case i < 0 && m.URL == c.URL && v.Legacy != "":
			sealed = v.Legacy
		default:
			return Invalid
		}
		if i < 0 {
			if len(v.Entries) >= 64 {
				return Invalid
			}
			m.ID = modelPrefix + rand.Text()
			v.Entries = append(v.Entries, savedModel{m, sealed})
		} else {
			v.Entries[i] = savedModel{m, sealed}
		}
	}
	raw, err = v.encode()
	if err != nil {
		return err
	}
	return s.store.Save(ctx, c, raw)
}

// Resolve before building the prompt so input limits also follow the selection.
// 组装提示词前解析引用，使输入预算同时生效。
func resolveModel(c *Settings, raw, id string, stream bool) (string, string, error) {
	v, err := catalog(raw)
	if err != nil {
		return "", "", err
	}
	if !strings.HasPrefix(id, modelPrefix) {
		return v.Legacy, id, nil
	}
	i := v.index(id)
	if i < 0 {
		return "", "", Invalid
	}
	m := v.Entries[i]
	c.URL = m.URL
	if stream {
		c.ChatInput, c.ChatOutput, c.ChatEffort = m.Input, m.Output, m.Effort
	} else {
		c.SummaryInput, c.SummaryOutput, c.SummaryEffort = m.Input, m.Output, m.Effort
	}
	return m.Sealed, m.Model.Model, nil
}
