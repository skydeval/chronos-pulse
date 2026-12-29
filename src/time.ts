const EASTERN = "America/New_York";
const MAX_NAME = 64;

export interface TimeAnswer {
  utc_format: string;
  unix_timestamp: number;
  default_clock: { timezone: string; time: string };
  requested_clock: { timezone: string; time: string };
}

/** The message is written for whoever asked, person or model. */
export class BadTimezone extends Error {}

/**
 * Node reads these as time zones, but they are ambiguous or ignore daylight
 * saving, so an answer would often be wrong. The caller has to choose.
 */
const SUGGESTIONS: Record<string, string> = {
  EST: "'America/New_York'",
  EDT: "'America/New_York'",
  CST: "'America/Chicago' or 'Asia/Shanghai'",
  CDT: "'America/Chicago'",
  MST: "'America/Denver', or 'America/Phoenix' for Arizona",
  MDT: "'America/Denver'",
  PST: "'America/Los_Angeles'",
  PDT: "'America/Los_Angeles'",
  AKST: "'America/Anchorage'",
  AKDT: "'America/Anchorage'",
  HST: "'Pacific/Honolulu'",
  BST: "'Europe/London'",
  IST: "'Asia/Kolkata', 'Europe/Dublin' or 'Asia/Jerusalem'",
  JST: "'Asia/Tokyo'",
  KST: "'Asia/Seoul'",
  AST: "'America/Halifax' or 'America/Puerto_Rico'",
  ADT: "'America/Halifax'",
  WEST: "'Europe/Lisbon'",
  CEST: "'Europe/Paris' or 'Europe/Berlin'",
  EEST: "'Europe/Athens' or 'Europe/Helsinki'",
  MSK: "'Europe/Moscow'",
  AEST: "'Australia/Sydney', or 'Australia/Brisbane' for Queensland",
  AEDT: "'Australia/Sydney'",
  NZST: "'Pacific/Auckland'",
  NZDT: "'Pacific/Auckland'",
};

/** The only names of two to four letters that are real zones. */
const SHORT_ZONES = new Set([
  "GB", "NZ", "UTC", "GMT", "UCT", "CET", "MET", "EET", "WET", "PRC", "ROC", "ROK",
  "CUBA", "EIRE", "IRAN", "ZULU",
]);

function unknown(name: string): BadTimezone {
  const shown = name.length > MAX_NAME ? name.slice(0, MAX_NAME) + "…" : name;
  const hint = SUGGESTIONS[name.toUpperCase()];
  return new BadTimezone(
    hint
      ? `'${shown}' is an abbreviation, not a timezone name. Use ${hint}.`
      : `Unknown timezone: '${shown}'. Use IANA names like 'America/New_York', ` +
        `'Europe/London', 'Asia/Tokyo' or 'UTC'.`,
  );
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** "-05:00", or "Z" when there is no offset. */
function offsetText(minutes: number): string {
  if (minutes === 0) return "Z";
  const size = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

function clock(now: Date, minutes: number, label: string): string {
  const local = new Date(now.getTime() + minutes * 60_000).toISOString().slice(0, -1);
  return local + offsetText(minutes) + (label && `[${label}]`);
}

/** Handles "Z", "UT", "+05:30", "-3" and "UTC+2". Undefined if it is none of these. */
function fixedOffset(now: Date, name: string): string | undefined {
  if (name === "Z") return clock(now, 0, "");
  if (name === "UT") return clock(now, 0, name);
  const found = /^(UTC|GMT|UT)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(name);
  if (!found) return undefined;
  const [, prefix = "", sign, hours, minutes = "0"] = found;
  const size = Number(hours) * 60 + Number(minutes);
  if (Number(minutes) > 59 || size > 18 * 60) throw unknown(name);
  const total = sign === "-" && size > 0 ? -size : size;
  return clock(now, total, prefix && prefix + (total ? offsetText(total) : ""));
}

function zoneOffset(now: Date, name: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: name,
    hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const local = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return Math.round((local - Math.floor(now.getTime() / 1000) * 1000) / 60_000);
}

function inZone(now: Date, name: string): string {
  const fixed = fixedOffset(now, name);
  if (fixed) return fixed;
  if (name.length > MAX_NAME) throw unknown(name);
  if (/^[a-z]{1,4}$/i.test(name) && !SHORT_ZONES.has(name.toUpperCase())) throw unknown(name);
  let minutes: number;
  try {
    minutes = zoneOffset(now, name);
  } catch {
    throw unknown(name);
  }
  return clock(now, minutes, name);
}

/** The current time in UTC, Eastern and the zone asked for. Throws BadTimezone. */
export function currentTime(timezone?: string, now: Date = new Date()): TimeAnswer {
  const requested = timezone || EASTERN;
  return {
    utc_format: now.toISOString(),
    unix_timestamp: Math.floor(now.getTime() / 1000),
    default_clock: { timezone: "EST/EDT", time: inZone(now, EASTERN) },
    requested_clock: { timezone: requested, time: inZone(now, requested) },
  };
}
