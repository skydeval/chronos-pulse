#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type NextFunction, type Request, type Response } from "express";
import { buildServer } from "./server.js";
import { BadTimezone, currentTime } from "./time.js";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";
const MCP_TIMEOUT = Number(process.env.MCP_TIMEOUT_MS ?? 10_000);
const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));

const app = express();
app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  next();
});

// Any website may use the API and the MCP server: they hold nothing private.
app.use(["/api", "/mcp"], (req, res, next) => {
  res.set({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, mcp-session-id, mcp-protocol-version",
    "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
    "Cache-Control": "no-store",
  });
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

function apiError(req: Request, res: Response, status: number, error: string, message: string): void {
  res.status(status).json({ timestamp: new Date().toISOString(), status, error, message, path: req.baseUrl + req.path });
}

app.get("/api/time", (req, res) => {
  const { tz } = req.query;
  if (tz !== undefined && typeof tz !== "string") {
    apiError(req, res, 400, "Bad Request", "Give one tz at a time.");
    return;
  }
  try {
    res.json(currentTime(tz));
  } catch (err) {
    if (!(err instanceof BadTimezone)) throw err;
    apiError(req, res, 400, "Bad Request", err.message);
  }
});
app.all("/api/time", (req, res) => {
  res.set("Allow", "GET, HEAD, OPTIONS");
  apiError(req, res, 405, "Method Not Allowed", "Use GET.");
});
app.use("/api", (req, res) => apiError(req, res, 404, "Not Found", "There is only /api/time."));

app.get(["/health", "/mcp-health"], (_req, res) => {
  res.json({ status: "ok", server: "chrysanthemum-time-mcp" });
});

function rpcError(res: Response, status: number, code: number, message: string): void {
  res.status(status).json({ jsonrpc: "2.0", error: { code, message }, id: null });
}

// Stateless: every request gets its own server and transport, so there are no sessions.
app.post("/mcp", express.json({ limit: "64kb" }), async (req, res) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  // A cancelled call never gets an answer, so the request must not wait for one.
  const timer = setTimeout(() => {
    if (res.headersSent) res.destroy();
    else rpcError(res, 504, -32000, "The request took too long");
  }, MCP_TIMEOUT);
  res.on("close", () => {
    clearTimeout(timer);
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (_req, res) => {
  res.set("Allow", "POST, OPTIONS");
  rpcError(res, 405, -32000, "Method not allowed (stateless server: POST only)");
});

app.use(express.static(PUBLIC));

app.use((err: Error & { status?: number }, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error("[chronos-pulse] error:", err);
  const message = status === 500 ? "Internal server error" : "The request could not be read";
  if (req.path === "/mcp") rpcError(res, status, status === 500 ? -32603 : -32700, message);
  else res.status(status).type("text").send(message);
});

const listener = app.listen(PORT, HOST, (err?: Error) => {
  if (err) {
    console.error("[chronos-pulse] could not start:", err.message);
    process.exit(1);
  }
  console.error(`[chronos-pulse] listening on ${HOST}:${PORT}`);
});
listener.requestTimeout = 30_000;

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    listener.close(() => process.exit(0));
    listener.closeIdleConnections();
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}
