import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chinaClosedThrough, chinaUniverse, parseChinaHistory, readChinaRadar } from "../lib/china-radar.ts";
import { mergeRadar } from "../lib/market-radar.ts";

const file = "public/china-radar.json";
const now = Date.now();
const through = chinaClosedThrough(now);
const parse = value => readChinaRadar(value, now);

async function json(url, timeout = 8000) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  return response.json();
}

const history = [];
if (existsSync(file)) history.push(parse(JSON.parse(readFileSync(file, "utf8"))));
try {
  history.push(parse(await json("https://hyrose0704.github.io/qinglan-finance/china-radar.json")));
} catch {
  console.warn("Published A-share snapshot unavailable. Checking the bundled copy.");
}
const previous = history.flatMap(snapshot => snapshot?.series ?? []);
const latestCheck = Math.max(0, ...history.map(snapshot => Date.parse(snapshot?.checkedAt ?? "") || 0));
const fresh = [];
const failed = [];
const deadline = now + 80000;

async function collect({ symbol }) {
  const url = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=" + symbol + ",day,,,30,";
  try {
    const payload = await json(url, Math.max(1, Math.min(6500, deadline - Date.now())));
    const row = parseChinaHistory(payload, symbol, Date.now());
    if (!row) throw Error("missing or inconsistent closes");
    fresh.push(row);
  } catch (error) {
    failed.push(symbol + " " + error.message);
  }
}

// Refresh when a new Shanghai close becomes eligible and hourly during the first two
// hours of publication. Limit requests on holidays and bound delays to the Pages job.
const sinceClose = now - Date.parse(through + "T15:15:00+08:00");
const interval = sinceClose < 2 * 3600000 ? 3600000 : 6 * 3600000;
if (now - latestCheck >= interval || chinaClosedThrough(latestCheck) !== through || process.argv.includes("--force")) {
  for (let start = 0; start < chinaUniverse.length && Date.now() < deadline; start += 6) {
    await Promise.all(chinaUniverse.slice(start, start + 6).map(collect));
    if (!fresh.length && failed.length >= 12) break;
  }
  if (failed.length) console.warn("A-share requests failed:", failed.length, failed.slice(0, 3));
}

const snapshot = mergeRadar([...previous, ...fresh], fresh.length ? Date.now() : latestCheck);
if (snapshot.series.length) {
  writeFileSync(file, JSON.stringify(snapshot));
} else {
  console.warn("No dated A-share prices were available.");
}
console.log(`A-share watch through ${through}: ${fresh.length} refreshed, ${snapshot.series.length}/${chinaUniverse.length} available.`);
