export function mcpConnection(origin: string) {
  const url = origin + "/api/v1/mcp";
  const config = [
    "[mcp_servers.inkyla]",
    'url = "' + url + '"',
    'bearer_token_env_var = "INKYLA_MCP_TOKEN"',
  ].join("\n");
  return { url, config };
}
