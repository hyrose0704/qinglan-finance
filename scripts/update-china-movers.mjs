import { readFileSync, writeFileSync } from "node:fs";
import { CHINA_MOVERS_LIMIT, latestChinaMovers, parseChinaMovers, readChinaMovers } from "../lib/china-movers.ts";

const file = "public/china-movers.json";
const api = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.";
const published = "https://hyrose0704.github.io/qinglan-finance/china-movers.json";
async function get(url, charset = "utf-8") {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Referer: "https://finance.sina.com.cn/" },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  return new TextDecoder(charset).decode(await response.arrayBuffer());
}

async function rankings(ascending) {
  const query = new URLSearchParams({
    page: "1", num: String(CHINA_MOVERS_LIMIT), sort: "changepercent", asc: ascending ? "1" : "0", node: "hs_a",
  });
  const rows = JSON.parse(await get(api + "getHQNodeData?" + query, "gb18030"));
  if (!Array.isArray(rows) || !rows.length) throw Error("missing ranked A shares");
  return rows;
}

async function collect() {
  const [gainers, losers, total] = await Promise.all([
    rankings(false), rankings(true), get(api + "getHQNodeStockCount?node=hs_a").then(JSON.parse).catch(() => null),
  ]);
  const symbols = [...gainers, ...losers].map(row => row.symbol);
  if (!symbols.every(symbol => /^(sh|sz|bj)\d{6}$/.test(symbol))) throw Error("invalid stock code");
  const quotes = await get("https://hq.sinajs.cn/list=sh000001,sz399001," + symbols.join(","), "gb18030");
  const snapshot = parseChinaMovers(gainers, losers, total, quotes, Date.now());
  if (!snapshot) throw Error("inconsistent ranking, date or quote");
  return snapshot;
}

let local = null;
try { local = readChinaMovers(JSON.parse(readFileSync(file, "utf8")), Date.now()); } catch {}
const [online, fresh] = await Promise.all([
  get(published).then(text => readChinaMovers(JSON.parse(text), Date.now())).catch(() => null),
  collect().catch(error => {
    console.warn("Sina A-share movers unavailable:", error.message);
    return null;
  }),
]);
const snapshot = latestChinaMovers([local, online, fresh]);
if (snapshot) {
  writeFileSync(file, JSON.stringify(snapshot));
  console.log("A-share movers:", snapshot.date, snapshot.time, snapshot.phase,
    snapshot.gainers.length, snapshot.losers.length, snapshot === fresh ? "updated" : "retained dated snapshot");
} else {
  console.warn("No verified A-share movers available.");
}
