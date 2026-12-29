#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server.js";

async function main() {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Never log to stdout in stdio mode — it corrupts JSON-RPC framing.
  console.error("[chronos-pulse] stdio transport ready");
}

main().catch((err) => {
  console.error("[chronos-pulse] fatal:", err);
  process.exit(1);
});
