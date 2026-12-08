import { beijingDay, shiftDay } from "./domestic-gold.ts";
import { closedUsDay } from "./ndx.ts";

export interface CatalogItem {
  symbol: string;
  name: string;
  kind: "stock" | "etf" | "fund";
  currency: "CNY" | "USD";
  url: string;
  provider: string;
  peer?: string;
  closes: Record<string, number>;
  previousDates?: Record<string, string>;
  reference?: Record<string, number>;
}

const domestic = /^(?:sh|sz|bj)\d{6}$/;
const american = /^[A-Z]{1,5}$/;
const fundCode = /^fund\d{6}$/;
function validDate(day: string) {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day;
}
function positive(raw: unknown): number | null {
  if (typeof raw !== "number" && !(typeof raw === "string" && /^\d+(?:\.\d+)?$/.test(raw))) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function catalogItem(symbol: string, name: string, kind: CatalogItem["kind"]): CatalogItem | null {
  if (typeof symbol !== "string" || typeof name !== "string" || !name.trim() || name.length > 200) return null;
  const us = american.test(symbol);
  const fund = kind === "fund";
  if (fund ? !fundCode.test(symbol) : !["stock", "etf"].includes(kind) || !(us || domestic.test(symbol))) return null;
  const url = fund ? "https://fundf10.eastmoney.com/jjjz_" + symbol.slice(4) + ".html"
    : us ? "https://gu.qq.com/us" + symbol : "https://finance.sina.com.cn/realstock/company/" + symbol + "/nc.shtml";
  const label = Array.from(name.trim()).slice(0, 80).join("");
  return { symbol, name: label, kind, currency: us ? "USD" : "CNY", url,
    peer: kind === "stock" ? (us ? "SPY" : "sh000300") : undefined,
    provider: fund ? "天天基金 · 单位净值" : us ? "Nasdaq 名录 · 腾讯证券日线" : "新浪财经 · 收盘",
    closes: {}, previousDates: {}, reference: {} };
}

function domesticThrough(now: number) {
  const day = beijingDay(now);
  return now >= Date.parse(day + "T15:15:00+08:00") ? day : shiftDay(day, -1);
}

// Public snapshots use compact tuples. Each comparison is a dated prior close or a numeric
// reference supplied by the exchange feed. A numeric reference must never become a dated close.
type Price = [string, number, (string | number)?];
type Entry = [string, string, CatalogItem["kind"], Price[]];
export function encodeCatalog(items: CatalogItem[]): Entry[] {
  return items.map(item => {
    const days = Object.keys(item.closes).sort().slice(-28);
    const quotes: Price[] = days.map(day => {
      let previous = item.previousDates?.[day];
      // A matching, directly observed prior weekday can confirm a Sina reference.
      // Leave holiday gaps and ex-dividend resets undated until the daily series verifies them.
      if (!previous && item.currency === "CNY" && item.kind !== "fund" && item.reference?.[day]) {
        const prior = shiftDay(day, new Date(day).getUTCDay() === 1 ? -3 : -1);
        if (item.closes[prior] === item.reference[day]) previous = prior;
      }
      const basis = previous && days.includes(previous) ? previous : item.reference?.[day];
      return basis ? [day, item.closes[day], basis] : [day, item.closes[day]];
    });
    return [item.symbol, item.name, item.kind, quotes];
  });
}

export function readCatalog(value: unknown, now: number): CatalogItem[] | null {
  const data = value as { checkedAt: string; rows: Entry[] };
  if (!Array.isArray(data?.rows) || !(Date.parse(data.checkedAt) <= now + 60000)) return null;
  const seen = new Set<string>();
  const items: CatalogItem[] = [];
  const cn = domesticThrough(now), us = closedUsDay(now, 60), nav = beijingDay(now);
  for (const entry of data.rows) {
    if (!Array.isArray(entry)) continue;
    const [symbol, name, kind, prices] = entry;
    const item = catalogItem(symbol, name, kind);
    if (!item || seen.has(symbol) || !Array.isArray(prices)) continue;
    const through = kind === "fund" ? nav : item.currency === "USD" ? us : cn;
    for (const price of prices) {
      if (!Array.isArray(price)) continue;
      const [day, close, basis] = price;
      if (!validDate(day) || day > through || typeof close !== "number" || !positive(close)) continue;
      item.closes[day] = close;
      if (typeof basis === "string" && validDate(basis) && basis < day && item.closes[basis]) item.previousDates![day] = basis;
      if (kind !== "fund" && typeof basis === "number" && positive(basis)) item.reference![day] = basis;
    }
    seen.add(symbol);
    items.push(item);
  }
  return items.length ? items : null;
}

export function mergeCatalogItem(old: CatalogItem | undefined, fresh: CatalogItem): CatalogItem {
  if (!old || old.symbol !== fresh.symbol || old.kind !== fresh.kind) return fresh;
  const closes = { ...old.closes, ...fresh.closes };
  const previousDates = { ...old.previousDates };
  const reference = { ...old.reference };
  const days = Object.keys(fresh.closes).sort();
  for (const day of days) {
    // Recheck links after corrections. The oldest observation may have no comparison in this response.
    if (day !== days[0] || fresh.previousDates?.[day] || fresh.reference?.[day] || old.closes[day] !== fresh.closes[day]) {
      delete previousDates[day];
      delete reference[day];
    }
  }
  for (const [day, prior] of Object.entries(previousDates)) {
    if (old.closes[prior] !== closes[prior]) delete previousDates[day];
  }
  return { ...fresh, closes, previousDates: { ...previousDates, ...fresh.previousDates }, reference: { ...reference, ...fresh.reference } };
}

function comparable(current: number, previous: number, percent: unknown) {
  if (!/^-?\d+(\.\d+)?$/.test(String(percent))) return false;
  return Math.abs((current / previous - 1) * 100 - Number(percent)) <= 0.011;
}

export function parseFundTable(text: string, now: number): CatalogItem[] {
  const rows = text.match(/\bdatas:(\[.*?\]),count:/s);
  const dates = text.match(/\bshowday:\["([\d-]+)","([\d-]+)"\]/);
  if (!rows || !dates) return [];
  const [, day, previous] = dates;
  if (!validDate(day) || !validDate(previous) || previous >= day || day > beijingDay(now)) return [];
  let values: unknown;
  try { values = JSON.parse(rows[1]); } catch { return []; }
  if (!Array.isArray(values)) return [];
  const output: CatalogItem[] = [];
  for (const row of values) {
    if (!Array.isArray(row)) continue;
    const [code, name, , current, , prior, , , percent] = row;
    if (typeof name !== "string" || /美元|港币|港元|英镑|欧元|日元|澳元|加元|外币|现汇|现钞|USD|HKD/i.test(name)) continue;
    const item = catalogItem("fund" + code, name, "fund");
    if (!item) continue;
    const before = positive(prior), latest = positive(current);
    if (before) item.closes[previous] = before;
    if (latest) item.closes[day] = latest;
    if (before && latest && comparable(latest, before, percent)) item.previousDates![day] = previous;
    output.push(item);
  }
  return output;
}

export function parseUsDirectory(text: string): CatalogItem[] {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.startsWith("Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot Size|Test Issue|")) return [];
  const output: CatalogItem[] = [];
  for (const line of lines.slice(1)) {
    const [traded, symbol, name, , , etf, , test] = line.split("|");
    if (traded !== "Y" || test !== "N" || !american.test(symbol) || !["Y", "N"].includes(etf)) continue;
    if (etf === "N" && /\b(warrants?|units?|rights?|preferred|notes?|debentures?)\b/i.test(name)) continue;
    const item = catalogItem(symbol, name, etf === "Y" ? "etf" : "stock");
    if (item) output.push(item);
  }
  return output;
}

export function applySinaCloses(text: string, items: Map<string, CatalogItem>, now: number) {
  const through = domesticThrough(now);
  for (const match of text.matchAll(/hq_str_((?:sh|sz|bj)\d{6})="([^"]*)"/g)) {
    const item = items.get(match[1]), quote = match[2].split(",");
    const day = quote[30], close = positive(quote[3]), previous = positive(quote[2]);
    if (!item || !validDate(day) || day > through || !/^15:\d\d:\d\d$/.test(quote[31]) || !close || !positive(quote[8])) continue;
    item.closes[day] = close;
    if (previous) (item.reference ??= {})[day] = previous;
  }
}

type Nav = { FSRQ: string; DWJZ: string; JZZZL: string; NAVTYPE: string };
export function parseCatalogHistory(item: CatalogItem, payload: unknown, now: number): CatalogItem {
  const fresh = catalogItem(item.symbol, item.name, item.kind);
  if (!fresh) return item;
  if (item.kind === "fund") {
    const response = payload as { ErrorCode?: string; Datas?: Nav[] };
    if (String(response?.ErrorCode) !== "0" || !Array.isArray(response.Datas)) return item;
    const days = response.Datas.slice().reverse();
    const through = beijingDay(now);
    for (const [index, row] of days.entries()) {
      const day = row?.FSRQ, value = positive(row?.DWJZ);
      if (!validDate(day) || day > through || row.NAVTYPE !== "1" || !value) continue;
      if (fresh.closes[day]) return item;
      fresh.closes[day] = value;
      const previous = days[index - 1]?.FSRQ;
      if (previous < day && comparable(value, fresh.closes[previous], row.JZZZL)) fresh.previousDates![day] = previous;
    }
  } else {
    const us = item.currency === "USD";
    const symbol = us ? "us" + item.symbol : item.symbol;
    const response = payload as { code?: number; data?: Record<string, { day?: string[][]; qt?: Record<string, string[]> }> };
    const code = us ? Object.keys(response?.data || {}).find(key => key.startsWith(symbol + ".") && /^[A-Z]{1,4}$/.test(key.slice(symbol.length + 1))) || symbol : symbol;
    const history = response?.data?.[code], quote = history?.qt?.[code];
    if (response?.code !== 0 || !Array.isArray(history?.day) || !Array.isArray(quote)) return item;
    const market = { sh: "1", sz: "51", bj: "62" }[item.symbol.slice(0, 2)];
    if (us ? quote[2]?.split(".")[0] !== item.symbol : quote[0] !== market || quote[2] !== item.symbol.slice(2)) return item;
    const stamp = String(quote[30]).replace(/\D/g, "");
    const quoted = stamp.slice(0, 4) + "-" + stamp.slice(4, 6) + "-" + stamp.slice(6, 8);
    if (!validDate(quoted) || stamp.length !== 14) return item;
    const through = us ? closedUsDay(now, 60) : domesticThrough(now);
    const from = shiftDay(through, -180);
    let previous = "";
    for (const row of history.day) {
      if (!Array.isArray(row)) { previous = ""; continue; }
      const day = row[0], close = positive(row[2]);
      if (!validDate(day) || day < from || day > through || day > quoted || !close || !positive(row[5])) { previous = ""; continue; }
      if (day === quoted && (stamp.slice(8) < (us ? "160000" : "150000") || close !== Number(quote[3]))) continue;
      if (day <= previous) return item;
      fresh.closes[day] = close;
      const basis = day === quoted ? positive(quote[4]) : item.reference?.[day];
      if (basis && basis !== fresh.closes[previous]) fresh.reference![day] = basis;
      else if (previous) fresh.previousDates![day] = previous;
      previous = day;
    }
    fresh.provider = "腾讯证券 · 未复权收盘";
    fresh.url = "https://gu.qq.com/" + code;
  }
  return Object.keys(fresh.closes).length ? mergeCatalogItem(item, fresh) : item;
}

export async function loadCatalogHistory(item: CatalogItem): Promise<CatalogItem> {
  if (!catalogItem(item.symbol, item.name, item.kind)) return item;
  const code = item.currency === "USD" ? "us" + item.symbol : item.symbol;
  const daily = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param=";
  const url = item.kind === "fund"
    ? "https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList?FCODE=" + item.symbol.slice(4) + "&pageIndex=1&pageSize=36&deviceid=Wap&plat=Wap&product=EFund&version=6.3.8"
    : daily + code + ",day,,,36";
  const options = { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(8000) } as const;
  let result = item;
  try {
    const response = await fetch(url, options);
    if (!response.ok) return item;
    const payload = await response.json();
    result = parseCatalogHistory(item, payload, Date.now());
    // The generic US ticker often returns only the last trade. Resolve the exchange from its quote.
    const ticker = payload?.data?.[code]?.qt?.[code]?.[2];
    if (item.currency === "USD" && typeof ticker === "string" && ticker.startsWith(item.symbol + ".") && /^[A-Z]{1,5}\.[A-Z]{1,4}$/.test(ticker)) {
      const full = await fetch(daily + "us" + ticker + ",day,,,36", options);
      if (full.ok) result = parseCatalogHistory(result, await full.json(), Date.now());
    }
  } catch { /* A blocked feed leaves the public dated snapshot available. */ }
  return result;
}
