import { readFileSync, writeFileSync } from "node:fs";
import { ECB_URL, parseEcb, readFx } from "../lib/fx-history.ts";

const file = "public/fx-history.json";
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error("HTTP " + response.status);
  return response.text();
}
const results = await Promise.allSettled([
  get(ECB_URL).then(xml => parseEcb(xml, Date.now())),
  get("https://hyrose0704.github.io/qinglan-finance/fx-history.json").then(raw => readFx(JSON.parse(raw), Date.now())),
]);
const candidates = results.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : []);
try {
  const local = readFx(JSON.parse(readFileSync(file, "utf8")), Date.now());
  if (local) candidates.push(local);
} catch { /* First collection. */ }
const last = item => Object.keys(item.rates).sort().at(-1);
const latest = candidates.sort((a, b) => last(b).localeCompare(last(a)))[0];
if (latest) {
  writeFileSync(file, JSON.stringify(latest));
  console.log("ECB USD/CNY reference through", last(latest));
} else console.warn("No verified ECB reference rates.");
