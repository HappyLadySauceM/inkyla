package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/field"
)

type AISettings struct{ ent.Schema }

func (AISettings) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "agent_ai_settings"}}
}

func (AISettings) Fields() []ent.Field {
	return []ent.Field{
		field.Int64("version"),
		field.String("settings"),
		field.String("secret").Sensitive(),
	}
}

type AICall struct{ ent.Schema }

func (AICall) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "agent_ai_calls"}}
}

func (AICall) Fields() []ent.Field {
	return []ent.Field{
		field.String("id").Immutable(),
		field.Int64("created"),
		field.String("kind"),
		field.String("model"),
		field.Int("tokens"),
		field.Bool("success"),
		field.Int64("duration_ms"),
		field.Int("input_tokens").Optional().Nillable(),
		field.Int("output_tokens").Optional().Nillable(),
		field.String("failure"),
	}
}
