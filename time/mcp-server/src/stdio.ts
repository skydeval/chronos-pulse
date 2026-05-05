#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server.js";

async function main() {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Never log to stdout in stdio mode — it corrupts JSON-RPC framing.
  console.error("[chrysanthemum-time-mcp] stdio transport ready");
}

main().catch((err) => {
  console.error("[chrysanthemum-time-mcp] fatal:", err);
  process.exit(1);
});
