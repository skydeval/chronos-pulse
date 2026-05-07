import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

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
      version: "1.1.0",
    },
    {
      capabilities: { tools: {} },
      instructions:
        "Provides the current time from time.chrysanthemum.dev. " +
        "Call get_current_time before responding so you can register " +
        "the gap since the last message — minutes, hours, days — as " +
        "context for what the user said. If the user has stated their " +
        "local timezone (e.g. MST, PST, 'I'm in Tokyo'), pass it as " +
        "the timezone argument so the response includes their local time.",
    },
  );

  server.registerTool(
    "get_current_time",
    {
      title: "Get current time",
      description:
        "Fetches the current time from time.chrysanthemum.dev. Returns " +
        "UTC and Unix timestamp always; if a timezone is provided, also " +
        "returns the current time in that timezone. Call this before " +
        "responding to a message so you know how much time has passed " +
        "since the previous one. If the user has told you their local " +
        "timezone in this or a prior message, pass it as the timezone " +
        "argument — that way you can answer 'what time is it for me' " +
        "questions accurately.",
      inputSchema: {
        timezone: z
          .string()
          .optional()
          .describe(
            "Optional IANA timezone name (e.g. 'America/Phoenix', " +
              "'Europe/London', 'Asia/Tokyo', 'UTC'). Use this when the " +
              "user has told you their local timezone, or when they ask " +
              "for the time in a specific place. Common abbreviations " +
              "like 'MST', 'PST', 'EST' are NOT valid IANA names — " +
              "convert them ('MST' → 'America/Phoenix', 'PST' → " +
              "'America/Los_Angeles', 'EST' → 'America/New_York'). " +
              "Omit this parameter if the user hasn't specified a zone.",
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false, // time changes on every call
        openWorldHint: true, // hits an external API
      },
    },
    async ({ timezone }) => {
      try {
        const url = new URL(TIME_API_URL);
        if (timezone) {
          url.searchParams.set("tz", timezone);
        }

        const response = await fetch(url.toString(), {
          headers: { Accept: "application/json" },
        });

        if (response.status === 400) {
          // The Java app returns 400 for invalid timezone names — surface
          // that to the model cleanly so it can correct and retry.
          const body = await response.text();
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  `Invalid timezone: ${timezone}. ${body}\n\n` +
                  `Use IANA timezone names like 'America/New_York', ` +
                  `'Europe/London', 'Asia/Tokyo', or 'UTC'.`,
              },
            ],
          };
        }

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

        // Build a summary that includes requested-zone info when relevant.
        const lines = [
          `UTC: ${data.utc_format}`,
          `Eastern: ${data.default_clock.time} (${data.default_clock.timezone})`,
        ];
        if (timezone && data.requested_clock.timezone !== "America/New_York") {
          lines.push(
            `${data.requested_clock.timezone}: ${data.requested_clock.time}`,
          );
        }
        lines.push(`Unix: ${data.unix_timestamp}`);

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          structuredContent: {
            utc_format: data.utc_format,
            unix_timestamp: data.unix_timestamp,
            eastern_time: data.default_clock.time,
            eastern_timezone: data.default_clock.timezone,
            requested_time: data.requested_clock.time,
            requested_timezone: data.requested_clock.timezone,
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
