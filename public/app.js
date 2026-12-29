"use strict";

const byId = (id) => document.getElementById(id);
const root = document.documentElement;
const zone = byId("zone");
let ahead = 0; // how far the server's clock is ahead of this device's, in ms
const corrections = new Map(); // zone -> ms to add where this browser's zone rules are out of date

// Some browsers still list these places under an old name.
const RENAMED = {
  "Africa/Asmera": "Africa/Asmara", "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Godthab": "America/Nuuk", "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv", "Pacific/Enderbury": "Pacific/Kanton", "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

function currentName(name) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: RENAMED[name] ?? name }) && (RENAMED[name] ?? name);
  } catch {
    return name; // this browser does not know the new name yet
  }
}

const serverNow = () => new Date(Date.now() + ahead);
const placeOf = (name) => name.split("/").at(-1).replaceAll("_", " ");
const skyAt = (hour) => (hour < 5 || hour >= 20 ? "night" : hour < 7 ? "dawn" : hour < 17 ? "day" : "dusk");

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

const offsetOf = (now, timeZone) => browserOffset(now, timeZone) + (corrections.get(timeZone) ?? 0);

function offsetText(ms) {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  const pad = (value) => String(value).padStart(2, "0");
  return minutes ? `UTC${ms < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}` : "UTC";
}

function labelOf(name, now) {
  if (name === "UTC") return "UTC";
  const place = name.split("/").slice(1).reverse().join(", ").replaceAll("_", " ");
  return `${place} (${offsetText(offsetOf(now, name))})`;
}

// Fills one clock and returns the hour there, from 0 up to 24.
function show(id, now, timeZone) {
  const there = new Date(now.getTime() + (corrections.get(timeZone) ?? 0));
  const p = partsOf(there, timeZone);
  const hour = Number(p.hour);
  const twelve = byId("hour12").checked;
  const box = byId(id);
  box.dateTime = now.toISOString();
  box.querySelector(".hm").textContent = `${twelve ? hour % 12 || 12 : p.hour}:${p.minute}`;
  box.querySelector(".s").textContent = `:${p.second}`;
  box.querySelector(".half").textContent = twelve ? (hour < 12 ? " am" : " pm") : "";
  box.querySelector(".date").textContent = there.toLocaleDateString("en-GB", {
    timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  return hour + p.minute / 60;
}

// Puts the sun or the moon on its arc: 0 is the left horizon, 1 the right one.
function place(id, share) {
  const angle = Math.PI * (1 - share);
  byId(id).setAttribute("transform", `translate(${600 + 250 * Math.cos(angle)} ${318 - 115 * Math.sin(angle)}) scale(.8)`);
}

function draw() {
  const now = serverNow();
  show("utc", now, "UTC");
  const hour = show("local", now, zone.value);
  root.dataset.sky = skyAt(Math.floor(hour));
  place("sun", (hour - 5) / 15);
  place("moon", ((hour + 4) % 24) / 9);
  byId("unix").textContent = Math.floor(now / 1000);
}

let timer;
function tick() {
  draw();
  const every = byId("seconds").checked ? 1000 : 60_000;
  clearTimeout(timer);
  timer = setTimeout(tick, every - (serverNow() % every));
}

function describe() {
  const minutes = Math.round(offsetOf(serverNow(), zone.value) / 60_000);
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  const words = [hours && `${hours} hour${hours > 1 ? "s" : ""}`, rest && `${rest} minutes`].filter(Boolean).join(" ");
  byId("difference").textContent = minutes ? `${words} ${minutes < 0 ? "behind" : "ahead of"} UTC` : "The same as UTC";
  byId("place").textContent = placeOf(zone.value);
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
      [...zone.options].find((option) => option.value === name).text = labelOf(name, new Date(server));
      describe();
    }
    tick();
    report("");
  } catch {
    report("The server did not answer, so these clocks may be off.");
  }
}

// Grouped by region, so typing a city's name in the list finds it.
function fillZones() {
  const now = new Date();
  const groups = new Map([["Reference", ["UTC"]]]);
  for (const name of Intl.supportedValuesOf("timeZone").map(currentName).sort()) {
    const region = name.split("/")[0];
    if (region === name) continue;
    groups.set(region, [...(groups.get(region) ?? []), name]);
  }
  zone.replaceChildren(...[...groups].map(([region, names]) => {
    const group = document.createElement("optgroup");
    group.label = region;
    group.append(...names.map((name) => new Option(labelOf(name, now), name)));
    return group;
  }));
  zone.value = currentName(Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (!zone.value) zone.value = "America/New_York";
}

function saved(name) {
  try { return localStorage.getItem(name); } catch { return null; /* storage is off */ }
}

function save(name, value) {
  try { localStorage.setItem(name, value); } catch { /* storage is off */ }
}

function option(id, start, apply) {
  const box = byId(id);
  box.checked = saved(id) ? saved(id) === "on" : start;
  apply(box.checked);
  box.onchange = () => {
    save(id, box.checked ? "on" : "off");
    apply(box.checked);
    tick();
  };
}

fillZones();
option("seconds", true, (on) => document.body.classList.toggle("no-seconds", !on));
option("hour12", new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12, () => {});
option("dark", matchMedia("(prefers-color-scheme: dark)").matches, (on) => root.classList.toggle("dark", on));
zone.onchange = () => {
  describe();
  draw();
  sync();
};
byId("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(byId("address").textContent);
    byId("copied").textContent = "Address copied.";
  } catch {
    getSelection().selectAllChildren(byId("address"));
    byId("copied").textContent = "Your browser did not allow copying. The address is selected, so you can copy it yourself.";
  }
};
describe();
tick();
sync();
setInterval(sync, 60_000);
