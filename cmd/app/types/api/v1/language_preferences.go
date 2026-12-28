package v1

type LanguagePreferences struct {
	Reading string `json:"reading"`
	Admin   string `json:"admin"`
}
type LanguagePreferenceRequest struct {
	Scope  string  `json:"scope" binding:"required"`
	Locale *string `json:"locale" binding:"required"`
}
