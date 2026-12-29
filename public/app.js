"use strict";

const byId = (id) => document.getElementById(id);
const zone = byId("zone");
let ahead = 0; // how far the server's clock is ahead of this device's, in ms

function show(id, now, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(now).map((part) => [part.type, part.value]),
  );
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

async function sync() {
  try {
    const sent = Date.now();
    const response = await fetch("/api/time", { cache: "no-store" });
    if (!response.ok) throw new Error(response.status);
    const server = Date.parse((await response.json()).utc_format);
    ahead = server - (sent + Date.now()) / 2;
    byId("problem").textContent = "";
  } catch {
    byId("problem").textContent = "The server did not answer, so these clocks follow your device.";
  }
}

function fillZones() {
  const now = new Date();
  const offset = (timeZone) =>
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(now).find((part) => part.type === "timeZoneName").value.replace("GMT", "UTC");
  const names = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((name) => name !== "UTC")];
  zone.replaceChildren(...names.map((name) => new Option(`${name.replaceAll("_", " ")} (${offset(name)})`, name)));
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
zone.onchange = () => show("local", new Date(Date.now() + ahead), zone.value);
tick();
sync();
setInterval(sync, 60_000);
