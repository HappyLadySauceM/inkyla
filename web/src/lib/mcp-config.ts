export function mcpConnection(origin: string) {
  const url = origin + "/api/v1/mcp";
  const config = [
    "[mcp_servers.knowledge_core]",
    'url = "' + url + '"',
    'bearer_token_env_var = "KNOWLEDGE_CORE_MCP_TOKEN"',
  ].join("\n");
  return { url, config };
}
