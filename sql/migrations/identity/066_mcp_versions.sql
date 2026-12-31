ALTER TABLE identity_mcp_state ADD COLUMN version bigint NOT NULL DEFAULT 1;
ALTER TABLE identity_mcp_tokens ADD COLUMN version bigint NOT NULL DEFAULT 1;
