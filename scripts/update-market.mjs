import { NDX_SECID, NDX_URL, mergeNdxHistory, parseNdxKline } from "../lib/ndx.ts";
import { readFileSync, writeFileSync } from "node:fs";
import { buildMarket, normalizeIndexQuote } from "../lib/market.ts";
import { SGE_DELAYED_URL, SGE_DAILY_URL, beijingDay, shiftDay, collectDomesticGold } from "../lib/domestic-gold.ts";

const local = normalizeIndexQuote(JSON.parse(readFileSync("public/market.json", "utf8")));
async function get(url, referer, raw = false) {
  const r = await fetch(url, { headers: { Referer: referer, "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  return raw ? r.text() : r.json();
}
const kline = id => `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${id}&klt=101&fqt=0&lmt=120&end=20500101&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55`;
const results = await Promise.allSettled([
  get("https://hyrose0704.github.io/qinglan-finance/market.json", "https://hyrose0704.github.io"),
  get("https://hq.sinajs.cn/list=hf_XAU,DINIW,hf_NQ,fx_susdcny", "https://finance.sina.com.cn", true),
  get(kline("101.GC00Y"), "https://quote.eastmoney.com"),
  get(kline(NDX_SECID), "https://quote.eastmoney.com/"),
  get("https://api.fund.eastmoney.com/f10/lsjz?fundCode=019442&pageIndex=1&pageSize=30", "https://fundf10.eastmoney.com/"),
  get(SGE_DELAYED_URL, "https://www.sge.com.cn/", true),
  get(`${SGE_DAILY_URL}?start_date=${shiftDay(beijingDay(Date.now()), -14)}&end_date=${beijingDay(Date.now())}`, "https://www.sge.com.cn/", true),
]);
const value = (i, other = null) => results[i].status === "fulfilled" ? results[i].value : other;
const previous = value(0);
const fallback = previous?.quotes?.length && Date.parse(previous.fetchedAt) > Date.parse(local.fetchedAt) && Date.parse(previous.fetchedAt) <= Date.now() + 60000 ? previous : local;
const freshNdx = parseNdxKline(value(3), Date.now());
const ndx = mergeNdxHistory(local.histories.nasdaq, previous?.ndxSource === NDX_URL && Array.isArray(previous?.histories?.nasdaq) ? previous.histories.nasdaq : [], freshNdx);
if (!freshNdx.length) console.warn("NDX close feed unavailable; using only the last verified dated observations.");
const data = buildMarket({ sina: value(1, ""), gold: value(2), nasdaq: ndx, fund: value(4), fetchedAt: new Date().toISOString() });
const domesticGold = collectDomesticGold(value(5, ""), value(6, ""), Date.now(), fallback.domesticGold);
data.domesticGold = domesticGold;
console.log(`Domestic gold: ${domesticGold.quote?.kind || "unavailable"}; quote day ${domesticGold.quote?.date || "missing"}; ${domesticGold.cached ? "retained dated cache" : "official source collected"}.`);
if (data.quotes.length) {
  data.mode = "snapshot"; data.snapshotAt = data.fetchedAt;
  data.histories.gold = data.histories.gold.length ? data.histories.gold : fallback.histories.gold;
  data.fund ??= fallback.fund;
  writeFileSync("public/market.json", JSON.stringify(normalizeIndexQuote(data)));
  console.log(`Market snapshot updated: ${data.quotes.length} quotes; NAV date ${data.fund?.date || "unavailable"}.`);
} else {
  writeFileSync("public/market.json", JSON.stringify(normalizeIndexQuote({ ...fallback, ndxSource: NDX_URL, histories: { ...fallback.histories, nasdaq: ndx }, domesticGold, mode: "snapshot", errors: ["在线报价暂不可用，保留有日期的有效数据"] })));
  console.warn("Market sources unavailable. Previous dated snapshot retained; no synthetic prices generated.");
}
