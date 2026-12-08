import { readFileSync, writeFileSync } from "node:fs";
import { parseSina, parseKline, parseFund, withNasdaqCloses } from "../lib/market.ts";
import { NDX_SECID, parseNdxKline } from "../lib/ndx.ts";
import { SGE_DELAYED_URL, SGE_DAILY_URL, beijingDay, shiftDay, collectDomesticGold } from "../lib/domestic-gold.ts";

const local = JSON.parse(readFileSync("public/market.json", "utf8"));
async function get(url, referer, raw = false) {
  const r = await fetch(url, { headers: { Referer: referer, "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  return raw ? r.text() : r.json();
}
const kline = id => `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${id}&klt=101&fqt=0&lmt=120&end=20500101&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55`;
const results = await Promise.allSettled([
  get("https://hyrose0704.github.io/qinglan-finance/market.json", "https://hyrose0704.github.io"),
  get("https://hq.sinajs.cn/list=hf_XAU,DINIW,fx_susdcny", "https://finance.sina.com.cn", true),
  get(kline("101.GC00Y"), "https://quote.eastmoney.com"),
  get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=NASDAQ100&cosd=${shiftDay(beijingDay(Date.now()), -220)}`, "https://fred.stlouisfed.org/", true),
  get("https://api.fund.eastmoney.com/f10/lsjz?fundCode=019442&pageIndex=1&pageSize=30", "https://fundf10.eastmoney.com/"),
  get(SGE_DELAYED_URL, "https://www.sge.com.cn/", true),
  get(`${SGE_DAILY_URL}?start_date=${shiftDay(beijingDay(Date.now()), -14)}&end_date=${beijingDay(Date.now())}`, "https://www.sge.com.cn/", true),
  get(kline(NDX_SECID), "https://quote.eastmoney.com/"),
]);
const value = (i, other = null) => results[i].status === "fulfilled" ? results[i].value : other;
const previous = value(0);
const fallback = previous?.quotes?.length && Date.parse(previous.fetchedAt) > Date.parse(local.fetchedAt) && Date.parse(previous.fetchedAt) <= Date.now() + 60000 ? previous : local;
const fetchedAt = new Date().toISOString();
const quotes = parseSina(value(1, ""));
const gold = parseKline(value(2));
const domesticGold = collectDomesticGold(value(5, ""), value(6, ""), Date.now(), fallback.domesticGold);
console.log(`Domestic gold: ${domesticGold.quote?.kind || "unavailable"}; quote day ${domesticGold.quote?.date || "missing"}; ${domesticGold.cached ? "retained dated cache" : "official source collected"}.`);
const data = withNasdaqCloses({
  mode: "snapshot", fetchedAt, snapshotAt: quotes.length ? fetchedAt : fallback.snapshotAt || fallback.fetchedAt,
  quotes: quotes.length ? quotes : fallback.quotes,
  histories: { gold: gold.length ? gold : fallback.histories.gold, nasdaq: [] },
  fund: parseFund(value(4)) ?? fallback.fund, domesticGold,
  errors: quotes.length ? [] : ["新浪行情暂不可用，保留上次有效报价"],
}, value(3, ""), fetchedAt, previous ? [local, previous] : [local]);
const reference = new Map(parseNdxKline(value(7), Date.now()).map(row => [row.date, row.value]));
const differences = data.histories.nasdaq.filter(row => reference.has(row.date) && reference.get(row.date) !== row.value);
if (differences.length) {
  const last = differences.at(-1);
  const warning = `纳指 100 有 ${differences.length} 个交易日与东方财富不同，采用 FRED。最近差异为 ${last.date}，FRED ${last.value} 点，东方财富 ${reference.get(last.date)} 点。`;
  data.errors.push(warning);
  console.warn("::warning::" + warning);
}
writeFileSync("public/market.json", JSON.stringify(data));
console.log("FRED NASDAQ100:", data.histories.nasdaq.at(-1), data.nasdaqFetchedAt);
for (const message of data.errors) console.warn(message);
console.log(`Market snapshot updated: ${data.quotes.length} quotes; NAV date ${data.fund?.date || "unavailable"}.`);
