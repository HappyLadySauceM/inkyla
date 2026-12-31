package v1

type AISettings struct {
	Version       int64  `json:"Version"`
	URL           string `json:"URL"`
	SummaryInput  int    `json:"SummaryInput"`
	SummaryOutput int    `json:"SummaryOutput"`
	SummaryEffort string `json:"SummaryEffort"`
	ChatInput     int    `json:"ChatInput"`
	ChatOutput    int    `json:"ChatOutput"`
	ChatEffort    string `json:"ChatEffort"`
	SummaryModel  string `json:"SummaryModel"`
	ChatModel     string `json:"ChatModel"`
	Prompt        string `json:"Prompt"`
	Summary       bool   `json:"Summary"`
	Chat          bool   `json:"Chat"`
	Minute        int    `json:"Minute"`
	Daily         int    `json:"Daily"`
	Total         int    `json:"Total"`
	Output        int    `json:"Output"`
}

type AIModel struct {
	ID     string `json:"ID"`
	Name   string `json:"Name"`
	URL    string `json:"URL"`
	Model  string `json:"Model"`
	Input  int    `json:"Input"`
	Output int    `json:"Output"`
	Effort string `json:"Effort"`
}
type AISettingsRequest struct {
	ModelChange *AIModel `json:"ModelChange,omitempty"`
	Remove      bool     `json:"Remove,omitempty"`
	AISettings
	Key   string `json:"Key"`
	Clear bool   `json:"Clear"`
}

type AITestRequest struct {
	AISettingsRequest
	Target string `json:"Target" enums:"summary,chat"`
}

type AISettingsResponse struct {
	Models []AIModel `json:"Models"`
	AISettings
	HasKey bool `json:"HasKey"`
	Ready  bool `json:"Ready"`
}

type SummaryRequest struct {
	Locale string `json:"Locale,omitempty"`
	Title  string `json:"Title"`
	Body   string `json:"Body"`
}

type AIUsageResponse struct {
	Day      string `json:"Day"`
	Kind     string `json:"Kind"`
	Calls    int64  `json:"Calls"`
	Failures int64  `json:"Failures"`
	Tokens   int64  `json:"Tokens"`
}

type AICallResponse struct {
	InputTokens  *int   `json:"InputTokens"`
	OutputTokens *int   `json:"OutputTokens"`
	Failure      string `json:"Failure"`
	ID           string `json:"ID"`
	Created      int64  `json:"Created"`
	Kind         string `json:"Kind"`
	Model        string `json:"Model"`
	Tokens       int    `json:"Tokens"`
	Success      bool   `json:"Success"`
	DurationMS   int64  `json:"DurationMS"`
}

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type ChatRequest struct {
	Locale   string        `json:"Locale,omitempty"`
	Question string        `json:"Question"`
	Slug     string        `json:"Slug"`
	History  []ChatMessage `json:"History"`
}

type ChatTool struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	State string `json:"state"`
	Count int    `json:"count"`
}
type ChatSource struct {
	URL   string `json:"URL,omitempty"`
	Title string `json:"Title"`
	Slug  string `json:"Slug"`
}

type ChatConfigResponse struct {
	Enabled bool `json:"enabled"`
}

type ChatEvent struct {
	Tool    *ChatTool     `json:"tool,omitempty"`
	Text    *string       `json:"text,omitempty"`
	Error   string        `json:"error,omitempty"`
	Sources *[]ChatSource `json:"sources,omitempty"`
}

type AICallsResponse struct {
	Rows []AICallResponse `json:"Rows"`
	More bool             `json:"More"`
}
