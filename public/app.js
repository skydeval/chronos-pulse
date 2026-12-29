"use strict";

const byId = (id) => document.getElementById(id);
const zone = byId("zone");
let ahead = 0; // how far the server's clock is ahead of this device's, in ms
const corrections = new Map(); // zone -> ms to add where this browser's zone rules are out of date

function partsOf(now, timeZone) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(now).map((part) => [part.type, part.value]),
  );
}

// How far a zone is ahead of UTC by this browser's rules, in ms.
function browserOffset(now, timeZone) {
  const p = partsOf(now, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(now / 1000) * 1000;
}

function offsetText(ms) {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  const pad = (value) => String(value).padStart(2, "0");
  return minutes ? `UTC${ms < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}` : "UTC";
}

const label = (name, offset) => `${name.replaceAll("_", " ")} (${offsetText(offset)})`;

function show(id, now, timeZone) {
  const parts = partsOf(new Date(now.getTime() + (corrections.get(timeZone) ?? 0)), timeZone);
  const box = byId(id);
  box.dateTime = now.toISOString();
  box.querySelector(".clock").textContent = `${parts.hour}:${parts.minute}:${parts.second}`;
  box.querySelector(".date").textContent = `${parts.year}-${parts.month}-${parts.day}`;
}

function tick() {
  const now = new Date(Date.now() + ahead);
  show("utc", now, "UTC");
  show("local", now, zone.value);
  byId("unix").textContent = Math.floor(now.getTime() / 1000);
  setTimeout(tick, 1000 - now.getMilliseconds());
}

function report(problem) {
  if (byId("problem").textContent !== problem) byId("problem").textContent = problem;
}

async function sync() {
  const name = zone.value;
  try {
    const sent = Date.now();
    const response = await fetch(`/api/time?tz=${encodeURIComponent(name)}`, { cache: "no-store" });
    if (!response.ok) throw new Error(response.status);
    const answer = await response.json();
    const server = Date.parse(answer.utc_format);
    ahead = server - (sent + Date.now()) / 2;
    // "2026-01-15T12:00:00.250-05:00[...]": the first 23 characters are the local time.
    const offset = Date.parse(`${answer.requested_clock.time.slice(0, 23)}Z`) - server;
    const correction = offset - browserOffset(new Date(server), name);
    if (correction !== (corrections.get(name) ?? 0)) {
      corrections.set(name, correction);
      [...zone.options].find((option) => option.value === name).text = label(name, offset);
      show("local", new Date(Date.now() + ahead), zone.value);
    }
    report("");
  } catch {
    report("The server did not answer, so these clocks may be off.");
  }
}

function fillZones() {
  const now = new Date();
  const names = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((name) => name !== "UTC")];
  zone.replaceChildren(...names.map((name) => new Option(label(name, browserOffset(now, name)), name)));
  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  zone.value = names.includes(mine) ? mine : "America/New_York";
}

function useTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  byId("theme").setAttribute("aria-pressed", dark);
}

let saved = null;
try { saved = localStorage.getItem("theme"); } catch { /* storage is off */ }
useTheme(saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
byId("theme").onclick = () => {
  const dark = !document.documentElement.classList.contains("dark");
  useTheme(dark);
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch { /* storage is off */ }
};

fillZones();
zone.onchange = () => {
  show("local", new Date(Date.now() + ahead), zone.value);
  sync();
};
tick();
sync();
setInterval(sync, 60_000);
