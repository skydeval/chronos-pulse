import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const PORT = 18305;
const BASE = `http://127.0.0.1:${PORT}`;
let server;

before(async () => {
  server = spawn(process.execPath, ["build/http.js"], { env: { ...process.env, PORT, HOST: "127.0.0.1", MCP_TIMEOUT_MS: 500 }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve, reject) => {
    server.stderr.on("data", (text) => String(text).includes("listening") && resolve());
    server.on("exit", () => reject(new Error("the server stopped")));
  });
});
after(() => server.kill());

test("the time API", async () => {
  const response = await fetch(`${BASE}/api/time?tz=Asia/Tokyo`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-powered-by"), null);
  const body = await response.json();
  assert.ok(Math.abs(Date.parse(body.utc_format) - Date.now()) < 5000);
  assert.ok(body.requested_clock.time.endsWith("+09:00[Asia/Tokyo]"));
});

test("API errors say what is wrong", async () => {
  const bad = await fetch(`${BASE}/api/time?tz=PST`);
  assert.equal(bad.status, 400);
  const body = await bad.json();
  assert.match(body.message, /America\/Los_Angeles/);
  assert.equal(body.path, "/api/time");
  assert.equal((await fetch(`${BASE}/api/time?tz=UTC&tz=GMT`)).status, 400);
  assert.equal((await fetch(`${BASE}/api/time`, { method: "POST" })).status, 405);
  assert.equal((await fetch(`${BASE}/api/nope`)).status, 404);
});

/** fetch tidies up "/../" before sending; this sends the path as it is. */
const rawStatus = (path) => new Promise((resolve, reject) => {
  request({ host: "127.0.0.1", port: PORT, path }, (response) => {
    response.resume();
    resolve(response.statusCode);
  }).on("error", reject).end();
});

test("health and the page", async () => {
  for (const path of ["/health", "/mcp-health"]) {
    assert.equal((await (await fetch(BASE + path)).json()).status, "ok");
  }
  for (const [path, type] of [["/", "text/html"], ["/app.js", "text/javascript"], ["/style.css", "text/css"],
    ["/favicon.svg", "image/svg+xml"], ["/fonts/dm-sans.woff2", "font/woff2"]]) {
    const response = await fetch(BASE + path);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get("content-type").startsWith(type));
  }
  for (const path of ["/package.json", "/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/src/http.ts"]) {
    assert.equal(await rawStatus(path), 404, path);
  }
});

test("requests the MCP endpoint refuses", async () => {
  assert.equal((await fetch(`${BASE}/mcp`)).status, 405);
  assert.equal((await fetch(`${BASE}/mcp`, { method: "DELETE" })).status, 405);
  const post = (body) => fetch(`${BASE}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  const broken = await post("{");
  assert.equal(broken.status, 400);
  assert.equal((await broken.json()).error.code, -32700);
  assert.equal((await post(JSON.stringify({ x: "y".repeat(70_000) }))).status, 413);
  const options = await fetch(`${BASE}/mcp`, { method: "OPTIONS" });
  assert.equal(options.status, 204);
  assert.match(options.headers.get("access-control-allow-headers"), /mcp-protocol-version/);
});

test("a cancelled call does not hang", async () => {
  const response = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify([
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_current_time", arguments: {} } },
      { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } },
    ]),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 504);
  assert.equal((await response.json()).error.message, "The request took too long");
  assert.equal((await fetch(`${BASE}/health`)).status, 200);
});

async function checkTool(transport) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(transport);
  try {
    assert.match(client.getInstructions(), /Call get_current_time before responding/);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), ["get_current_time"]);
    assert.match(tools[0].inputSchema.properties.timezone.description, /'MST' → 'America\/Denver', or 'America\/Phoenix' for Arizona/);
    const call = (args) => client.callTool({ name: "get_current_time", arguments: args });
    const plain = await call({});
    assert.deepEqual(plain.content[0].text.split("\n").map((line) => line.split(":")[0]), ["UTC", "Eastern", "Unix"]);
    const tokyo = await call({ timezone: "Asia/Tokyo" });
    assert.match(tokyo.content[0].text, /^Asia\/Tokyo: .*\+09:00\[Asia\/Tokyo\]$/m);
    assert.deepEqual(Object.keys(tokyo.structuredContent), [
      "utc_format", "unix_timestamp", "eastern_time", "eastern_timezone", "requested_time", "requested_timezone",
    ]);
    const bad = await call({ timezone: "MST" });
    assert.equal(bad.isError, true);
    assert.match(bad.content[0].text, /'America\/Denver', or 'America\/Phoenix' for Arizona/);
  } finally {
    await client.close();
  }
}

test("the tool over HTTP", () => checkTool(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`))));
test("the tool over stdio", () => checkTool(new StdioClientTransport({ command: process.execPath, args: ["build/stdio.js"] })));

test("stops promptly when asked", async () => {
  const other = spawn(process.execPath, ["build/http.js"], { env: { ...process.env, PORT: PORT + 1 }, stdio: ["ignore", "ignore", "pipe"] });
  await new Promise((resolve) => other.stderr.on("data", resolve));
  const started = Date.now();
  other.kill("SIGTERM");
  assert.equal(await new Promise((resolve) => other.on("exit", resolve)), 0);
  assert.ok(Date.now() - started < 3000);
});
