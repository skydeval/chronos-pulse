import assert from "node:assert/strict";
import { test } from "node:test";
import { BadTimezone, currentTime } from "../build/time.js";

const WINTER = new Date("2026-01-15T17:00:00.250Z");
const SUMMER = new Date("2026-07-15T17:00:00.250Z");
const at = (now, zone) => currentTime(zone, now).requested_clock.time;

test("the whole answer keeps its shape", () => {
  assert.deepEqual(currentTime("Asia/Tokyo", WINTER), {
    utc_format: "2026-01-15T17:00:00.250Z",
    unix_timestamp: 1768496400,
    default_clock: { timezone: "EST/EDT", time: "2026-01-15T12:00:00.250-05:00[America/New_York]" },
    requested_clock: { timezone: "Asia/Tokyo", time: "2026-01-16T02:00:00.250+09:00[Asia/Tokyo]" },
  });
});

test("no zone, or an empty one, means Eastern", () => {
  for (const zone of [undefined, ""]) {
    assert.equal(currentTime(zone, WINTER).requested_clock.timezone, "America/New_York");
  }
});

test("daylight saving, odd offsets and zero", () => {
  assert.equal(at(SUMMER, "America/New_York"), "2026-07-15T13:00:00.250-04:00[America/New_York]");
  assert.equal(at(WINTER, "Europe/London"), "2026-01-15T17:00:00.250Z[Europe/London]");
  assert.equal(at(SUMMER, "Europe/London"), "2026-07-15T18:00:00.250+01:00[Europe/London]");
  assert.equal(at(WINTER, "America/St_Johns"), "2026-01-15T13:30:00.250-03:30[America/St_Johns]");
  assert.equal(at(WINTER, "Asia/Kathmandu"), "2026-01-15T22:45:00.250+05:45[Asia/Kathmandu]");
  assert.equal(at(WINTER, "Etc/GMT+5"), "2026-01-15T12:00:00.250-05:00[Etc/GMT+5]");
  assert.equal(at(WINTER, "UTC"), "2026-01-15T17:00:00.250Z[UTC]");
});

test("the hour the clocks change", () => {
  assert.match(at(new Date("2026-03-08T06:59:59Z"), "America/New_York"), /T01:59:59\.000-05:00/);
  assert.match(at(new Date("2026-03-08T07:00:00Z"), "America/New_York"), /T03:00:00\.000-04:00/);
  assert.match(at(new Date("2026-01-15T05:00:00Z"), "America/New_York"), /^2026-01-15T00:00:00/);
});

test("plain offsets", () => {
  assert.equal(at(WINTER, "Z"), "2026-01-15T17:00:00.250Z");
  assert.equal(at(WINTER, "+05:30"), "2026-01-15T22:30:00.250+05:30");
  assert.equal(at(WINTER, "-18:00"), "2026-01-14T23:00:00.250-18:00");
  assert.equal(at(WINTER, "UTC+2"), "2026-01-15T19:00:00.250+02:00[UTC+02:00]");
  assert.equal(at(WINTER, "GMT-3"), "2026-01-15T14:00:00.250-03:00[GMT-03:00]");
  assert.equal(at(WINTER, "UTC-0"), "2026-01-15T17:00:00.250Z[UTC]");
});

test("abbreviations are refused with the zone to use", () => {
  assert.throws(() => at(WINTER, "PST"), (e) => e instanceof BadTimezone && e.message.includes("America/Los_Angeles"));
  assert.throws(() => at(WINTER, "est"), (e) => e instanceof BadTimezone && e.message.includes("America/New_York"));
});

test("UT is UTC, and other common abbreviations get a hint", () => {
  assert.equal(at(WINTER, "UT"), "2026-01-15T17:00:00.250Z[UT]");
  for (const [zone, use] of [["CEST", "Europe/Paris"], ["AEST", "Australia/Sydney"], ["NZDT", "Pacific/Auckland"]]) {
    assert.throws(() => at(WINTER, zone), (e) => e instanceof BadTimezone && e.message.includes(use));
  }
});

test("anything else is refused", () => {
  for (const zone of ["Nope/Zone", "EET2", "ACT", "constructor", "__proto__", "+18:01", "+05:60", " UTC", "UTC ", "x".repeat(5000)]) {
    assert.throws(() => at(WINTER, zone), (e) => e instanceof BadTimezone && e.message.length < 250, zone);
  }
});

test("every zone Node lists has the right time and offset", () => {
  for (const now of [WINTER, SUMMER]) {
    for (const zone of Intl.supportedValuesOf("timeZone")) {
      const [time, label] = at(now, zone).split("[");
      assert.equal(label, `${zone}]`);
      assert.equal(time.slice(0, 19).replace("T", " "), now.toLocaleString("sv-SE", { timeZone: zone }), zone);
      assert.equal(Date.parse(time), now.getTime(), zone);
    }
  }
});
