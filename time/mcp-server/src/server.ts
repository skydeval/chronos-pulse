import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const TIME_API_URL =
  process.env.TIME_API_URL ?? "https://time.chrysanthemum.dev/api/time";

interface TimeApiResponse {
  utc_format: string;
  unix_timestamp: number;
  default_clock: { time: string; timezone: string };
  requested_clock: { time: string; timezone: string };
}

/**
 * Build a configured McpServer with all tools registered.
 * Both stdio.ts and http.ts call this; new tools get added here.
 */
export function buildServer(): McpServer {
  const server = new McpServer(
    {
      name: "chrysanthemum-time",
      version: "0.1.0",
    },
    {
      capabilities: { tools: {} },
      instructions:
        "Provides the current time from time.chrysanthemum.dev. " +
        "Call get_current_time before responding so you can register " +
        "the gap since the last message — minutes, hours, days — as " +
        "context for what the user said.",
    },
  );

  server.registerTool(
    "get_current_time",
    {
      title: "Get current time",
      description:
        "Fetches the current time from time.chrysanthemum.dev. Returns " +
        "UTC, Unix timestamp, and Eastern Time. Call this before " +
        "responding to a message so you know how much time has passed " +
        "since the previous one.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false, // time changes on every call
        openWorldHint: true, // hits an external API
      },
    },
    async () => {
      try {
        const response = await fetch(TIME_API_URL, {
          headers: { Accept: "application/json" },
        });

        if (!response.ok) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  `Time API returned ${response.status} ${response.statusText}. ` +
                  `The API at ${TIME_API_URL} may be temporarily unavailable.`,
              },
            ],
          };
        }

        const data = (await response.json()) as TimeApiResponse;

        const summary = [
          `UTC: ${data.utc_format}`,
          `Eastern: ${data.default_clock.time} (${data.default_clock.timezone})`,
          `Unix: ${data.unix_timestamp}`,
        ].join("\n");

        return {
          content: [{ type: "text", text: summary }],
          structuredContent: {
            utc_format: data.utc_format,
            unix_timestamp: data.unix_timestamp,
            eastern_time: data.default_clock.time,
            eastern_timezone: data.default_clock.timezone,
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          isError: true,
          content: [
            {
              type: "text",
              text:
                `Could not reach the time API at ${TIME_API_URL}: ${message}. ` +
                `Check that the server is reachable from this environment.`,
            },
          ],
        };
      }
    },
  );

  return server;
}
