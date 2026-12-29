# chronos-pulse

A clock for agents: a time API, and an MCP server that lets agents ask for the time.

Agents have no sense of when "now" is, or how long ago you last wrote. I made this
because mine kept wishing me a good night's sleep two hours into the work.

It runs at `time.chrysanthemum.dev`:

- <https://time.chrysanthemum.dev>: a page with two clocks
- <https://time.chrysanthemum.dev/api/time>: the time as JSON
- `https://time.chrysanthemum.dev/mcp`: the MCP server

## Give your agent a clock

**Claude (web and apps):** Settings, Connectors, Add custom connector, with the URL
`https://time.chrysanthemum.dev/mcp`.

**Claude Code:**

```sh
claude mcp add --transport http chronos-pulse https://time.chrysanthemum.dev/mcp
```

**Other clients:** use the same URL with the Streamable HTTP transport. There is no key
and no sign-in.

**On your own machine, without the network:** you need Node 22 or newer.

```sh
git clone https://github.com/skydeval/chronos-pulse.git
cd chronos-pulse
npm ci
npm run build
claude mcp add chronos-pulse -- node "$PWD/build/stdio.js"
```

It then uses your machine's clock.

## The tool

`get_current_time` returns UTC, Unix time and US Eastern time. With the optional
`timezone`, it adds the time there. The server also asks agents to check the time before
they answer, so they notice when hours or days have passed.

`timezone` is an IANA name such as `America/Chicago`, `Europe/London` or `UTC`, or an
offset such as `+05:30`. Abbreviations such as `PST` are refused, because many mean more
than one zone or ignore daylight saving. For the common ones, the error says
which name to use.

## The API

`GET /api/time`, with an optional `tz`: `/api/time?tz=Europe/London`

```json
{
  "utc_format": "2026-05-05T21:00:00.000Z",
  "unix_timestamp": 1778014800,
  "default_clock": {
    "timezone": "EST/EDT",
    "time": "2026-05-05T17:00:00.000-04:00[America/New_York]"
  },
  "requested_clock": {
    "timezone": "Europe/London",
    "time": "2026-05-05T22:00:00.000+01:00[Europe/London]"
  }
}
```

A timezone it does not know gets a `400` with a `message` that explains it. In a URL,
write the `+` of an offset as `%2B`. Any website may call the API. `/health` answers
while the server is up.

## Run your own

You need Docker with Compose.

```sh
git clone https://github.com/skydeval/chronos-pulse.git
cd chronos-pulse
docker compose up -d --build --wait
curl http://127.0.0.1:3005/api/time
```

It listens only on your machine; set `CHRONOS_PORT` for another port. To make it public,
put a proxy with HTTPS in front. [deploy/Caddyfile.snippet](deploy/Caddyfile.snippet) is
an example for Caddy. There are no rate limits, so add them in the proxy if you need them.

The time is the server's clock, so keep that in sync with NTP. Rebuild now and then with
`docker compose build --pull`: countries change their time zones, and the rules are part
of the image.

## Development

One small Node server, in `src/`:

| File | What it does |
|---|---|
| `time.ts` | works out the time and the zones |
| `server.ts` | the MCP tool |
| `http.ts` | the API, the MCP endpoint and the page in `public/` |
| `stdio.ts` | the MCP server for one local client |

```sh
npm ci
npm run build
npm test
npm start
```

## Changelog

**2.0**: One small server instead of three. The API and the MCP tool answer as before,
with these differences:

- A wrong timezone gets an error that says what to use instead.
- Any website may call the API, and `/health` works.
- Seconds have three decimals instead of nine.
- The local version needs no network.
- The Docker image has newer time zone rules, including Cuba's change of 2026.
- A new page: the sky follows the time in the zone you pick. It is built for
  accessibility and loads nothing from other sites.

**1.1**: The `timezone` parameter for `get_current_time`.

**1.0**: First release.

## How it's built

chronos-pulse is designed, directed and maintained by skydeval, with AI coding agents
writing most of the code. The tests run in CI on every change.

## License

[Apache 2.0](LICENSE). The DM Sans font in `public/fonts/` has its own
[license](public/fonts/DM-Sans-LICENSE.txt), the SIL Open Font License.
