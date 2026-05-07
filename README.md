# chronos-pulse

A time API and an MCP server wrapper. A clock for agents.

`time.chrysanthemum.dev` returns the current time as JSON. The MCP server exposes that same data as a tool any [Model Context Protocol](https://modelcontextprotocol.io) client can discover and call — Claude, Cursor, Windsurf, or anything else that speaks MCP.

The point: agents typically have no sense of when "now" is, or how much time has passed between messages in a conversation. This gives them one.

## Live endpoints

- `https://time.chrysanthemum.dev` — landing page with live clock
- `https://time.chrysanthemum.dev/api/time` — JSON time endpoint
- `https://time.chrysanthemum.dev/mcp` — MCP server (POST only, JSON-RPC 2.0)

## API

### `GET /api/time`

Optional query parameter: `?tz=Europe/London` (any IANA timezone name).

```json
{
  "utc_format": "2026-05-05T21:00:00.000Z",
  "unix_timestamp": 1778014800,
  "default_clock": {
    "timezone": "EST/EDT",
    "time": "2026-05-05T17:00:00.000-04:00[America/New_York]"
  },
  "requested_clock": {
    "timezone": "America/New_York",
    "time": "2026-05-05T17:00:00.000-04:00[America/New_York]"
  }
}
```

Invalid timezones return `400` with a useful message.

## MCP

One tool: `get_current_time`.

**Inputs:**
- `timezone` *(optional, string)* — an IANA timezone name like `America/Phoenix`, `Europe/London`, `Asia/Tokyo`, or `UTC`. When provided, the response includes the current time in that zone alongside UTC and Eastern. Common abbreviations (`MST`, `PST`, `EST`) are not valid IANA names — clients should convert them before passing. Invalid timezones return a clean error the model can correct from.

**Returns:** UTC, Unix timestamp, and Eastern Time always; the requested zone's time when one is provided. Both as a human-readable text block and as `structuredContent` JSON.

The tool description tells the model to pass the user's timezone whenever it's known from conversation — so a user can say "I'm in Chicago" once and subsequent time lookups include their local time without further prompting.

### Use as a remote connector (claude.ai)

Settings → Connectors → Add custom connector

- URL: `https://time.chrysanthemum.dev/mcp`

### Use locally (Claude Desktop)

Build the stdio entry point:

```bash
cd mcp-server
npm install
npm run build
```

Then in `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "chronos-pulse": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server/build/stdio.js"]
    }
  }
}
```

## Architecture

```
chronos-pulse/
├── docker-compose.yml          # orchestrates all three services
├── time/
│   ├── index.html              # landing page with live clock
│   ├── java-app/               # Spring Boot time API
│   ├── heartbeat-script/       # health-pinger
│   └── mcp-server/             # TypeScript MCP server (stdio + HTTP)
└── deploy/
    └── Caddyfile.snippet       # reverse proxy config
```

Three containers on a private bridge network:

- **time-api** — Spring Boot (Java 17). Serves `/api/time`. Bound to `127.0.0.1:8080` on the host; Caddy proxies `https://time.chrysanthemum.dev/api/*` to it. Exposes `/actuator/health` for the docker healthcheck.
- **chronos-pulse** — small Python script that pings the API once a minute. Useful as a liveness signal in docker logs.
- **mcp** — TypeScript MCP server (`@modelcontextprotocol/sdk`). Reaches the time API by container name on the shared network. Stateless streamable-HTTP transport: every request gets a fresh `McpServer` instance. Bound to `127.0.0.1:3005` on the host; Caddy proxies `/mcp` to it.

[Caddy](https://caddyserver.com) handles TLS automatically via Let's Encrypt.

## Local development

```bash
git clone https://github.com/skydeval/chronos-pulse.git
cd chronos-pulse
docker compose up -d --build
docker compose ps
```

Verify:

```bash
curl http://127.0.0.1:8080/api/time
curl http://127.0.0.1:3005/health

curl -X POST http://127.0.0.1:3005/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

## Adding tools

Edit `time/mcp-server/src/server.ts` and add another `server.registerTool(...)` block. Both transports (stdio + HTTP) pick up new tools automatically. Rebuild:

```bash
docker compose up -d --build mcp
```

## Deploy

The included `Caddyfile.snippet` mounts everything under one hostname. Drop it into your existing Caddyfile, point DNS at the server, and Caddy provisions a TLS cert on first request.

## Changelog

**1.1** — Added optional `timezone` parameter to the `get_current_time` MCP tool. Clients can now pass an IANA timezone name (e.g. `America/Chicago`) to get the current time in that zone alongside UTC and Eastern. Invalid timezones surface a clean error so the model can self-correct. No changes to the underlying API — it already accepted `?tz=`; the MCP wrapper just exposes that capability now.

**1.0** — Initial release. Time API + MCP server, Dockerized, deployed at `time.chrysanthemum.dev`.

## License

Apache 2.0.
