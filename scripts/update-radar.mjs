import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { shiftDay } from "../lib/domestic-gold.ts";
import { closedThrough, mergeRadar, parseHistory, readRadar, universe } from "../lib/market-radar.ts";

const file = "public/radar.json";
const now = Date.now();
const through = closedThrough(now);
async function json(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.json();
}
const cached = [];
if (existsSync(file)) cached.push(readRadar(JSON.parse(readFileSync(file, "utf8")), now));
try {
  cached.push(readRadar(await json("https://hyrose0704.github.io/qinglan-finance/radar.json"), now));
} catch {
  console.warn("Published market watch unavailable. Using the dated local copy if needed.");
}
const previous = cached.flatMap(snapshot => snapshot?.series ?? []);
const last = Math.max(...cached.map(snapshot => Date.parse(snapshot?.checkedAt ?? "1970-01-01")));
const fresh = [];
// Pages also runs intraday. Recheck daily closes hourly, or at the start of a new close window.
if (now - last >= 3600000 || closedThrough(last) !== through || process.argv.includes("--force")) {
  async function collect(item) {
    const params = new URLSearchParams({
      assetclass: item.group === "个股" ? "stocks" : "etf",
      fromdate: shiftDay(through, -48), todate: through, limit: "50",
    });
    try {
      const result = await json(`https://api.nasdaq.com/api/quote/${item.symbol}/historical?${params}`);
      const row = parseHistory(result, item.symbol, Date.now());
      if (!row) throw Error("missing or inconsistent closes");
      fresh.push(row);
    } catch (error) {
      console.warn(`${item.symbol}: ${error.message}. Retaining dated observations if available.`);
    }
  }
  // Bound provider outages so the larger watchlist cannot hold up the morning brief.
  for (let i = 0; i < universe.length && Date.now() - now < 80000; i += 4) {
    await Promise.all(universe.slice(i, i + 4).map(collect));
    if (i >= 8 && !fresh.length) break;
  }
}
const snapshot = mergeRadar([...previous, ...fresh], fresh.length ? Date.now() : last);
if (snapshot.series.length) {
  writeFileSync(file, JSON.stringify(snapshot));
} else {
  console.warn("No verified market watch observations available.");
}
console.log(`Market watch through ${through}: ${fresh.length} refreshed, ${snapshot.series.length} dated series available.`);
