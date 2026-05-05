#!/usr/bin/env node
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type Request, type Response } from "express";
import { buildServer } from "./server.js";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0"; // bind all in-container; Caddy proxies in

async function main() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Permissive CORS — public time service. Tighten if tools touch private data.
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, mcp-session-id, mcp-protocol-version",
    );
    res.header(
      "Access-Control-Expose-Headers",
      "mcp-session-id, mcp-protocol-version",
    );
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok", server: "chrysanthemum-time-mcp" });
  });

  // Stateless: fresh server + transport per request. Trivially scalable,
  // no session state. The recommended pattern for stateless tool servers.
  app.post("/mcp", async (req: Request, res: Response) => {
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on("close", () => {
      transport.close();
      server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("[chrysanthemum-time-mcp] POST /mcp error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    }
  });

  // Stateless mode: GET/DELETE are session operations; politely reject.
  app.get("/mcp", (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed (stateless server: POST only)",
      },
      id: null,
    });
  });

  app.delete("/mcp", (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed (stateless server: POST only)",
      },
      id: null,
    });
  });

  app.listen(PORT, HOST, () => {
    console.error(
      `[chrysanthemum-time-mcp] HTTP transport listening on ${HOST}:${PORT}`,
    );
  });
}

main().catch((err) => {
  console.error("[chrysanthemum-time-mcp] fatal:", err);
  process.exit(1);
});
