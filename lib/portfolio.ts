import type { ExtraBalances } from "./finance.ts";
import type { Position } from "./positions.ts";
import type { CatalogItem } from "./security-catalog.ts";
import type { FxHistory } from "./fx-history.ts";
import { universe, type Instrument, type Radar } from "./market-radar.ts";
import { chinaUniverse } from "./china-radar.ts";

export interface Security extends Omit<CatalogItem, "kind"> {
  kind: Position["kind"];
  peer?: string;
  watch?: string;
  sources?: Record<string, { provider: string; url: string }>;
}
export const dedicatedFund = "fund019442";
export const kindLabel = { stock: "股票", etf: "场内 ETF", fund: "场外基金", index: "指数" };
export const bucketLabel = { equity: "权益类", gold: "黄金类", stable: "稳健类" };
export const ticker = (symbol: string) => symbol.replace(/^fund/, "").toUpperCase();

// One common period, in one currency, with no changes in the quantities held.
export function returnContributions(rows: { name: string; opening: number; amount: number }[]) {
  if (rows.length < 2 || rows.some(row => !Number.isFinite(row.opening) || row.opening <= 0
    || !Number.isFinite(row.amount) || row.amount < -row.opening)) return null;
  const opening = rows.reduce((total, row) => total + row.opening, 0);
  const amount = rows.reduce((total, row) => total + row.amount, 0);
  if (![opening, amount, amount / opening].every(Number.isFinite)) return null;
  const items = rows.map(row => ({
    ...row, weight: row.opening / opening, change: row.amount / row.opening, contribution: row.amount / opening,
  }));
  return { opening, amount, change: amount / opening, items };
}

export function trackedSecurities(china: Radar | null, us: Radar | null) {
  const result = new Map<string, Security>();
  function add(items: Instrument[], snapshot: Radar | null, currency: Position["currency"]) {
    const prices = new Map(snapshot?.series.map(row => [row.symbol, row.closes]));
    const sessions = [...new Set([...prices.values()].flatMap(row => Object.keys(row)))].sort();
    const previousDates = Object.fromEntries(sessions.slice(1).map((day, i) => [day, sessions[i]]));
    for (const item of items) {
      const kind = item.group === "指数" ? "index" : item.group === "个股" ? "stock" : "etf";
      const url = item.url || `https://www.nasdaq.com/market-activity/${kind === "stock" ? "stocks" : "etf"}/${item.symbol.toLowerCase()}/historical`;
      result.set(item.symbol, { ...item, kind, currency, url, provider: currency === "CNY" ? "腾讯证券" : "Nasdaq",
        closes: prices.get(item.symbol) || {}, previousDates });
    }
  }
  add(chinaUniverse, china, "CNY");
  add(universe, us, "USD");
  return result;
}

export function searchSecurities(items: Map<string, Security>, text: string) {
  const query = text.replace(/\s/g, "").toLowerCase();
  if (!query) return [];
  const exact: Security[] = [], starts: Security[] = [], others: Security[] = [];
  for (const item of items.values()) {
    const symbol = item.symbol.toLowerCase(), code = symbol.replace(/^(sh|sz|bj|fund)(?=\d)/, "");
    const name = item.name.replace(/\s/g, "").toLowerCase();
    if (symbol === query || code === query || name === query) exact.push(item);
    else if (symbol.startsWith(query) || code.startsWith(query) || name.startsWith(query)) starts.push(item);
    else if (name.includes(query) || symbol.includes(query)) others.push(item);
  }
  return [...exact, ...starts, ...others];
}

export function latestPrice(item?: Security) {
  const date = Object.keys(item?.closes || {}).sort().at(-1);
  return item && date ? { date, value: item.closes[date] } : null;
}

// Preserve the radar's checked history. Use a directory close only on a missing date,
// retaining its own source and comparison basis rather than stitching a return.
export function withFallback(primary: Security | undefined, other: Security): Security {
  if (!primary) return other;
  if (primary.kind !== other.kind || primary.currency !== other.currency || primary.symbol !== other.symbol) return primary;
  const extra = Object.keys(other.closes).filter(day => !primary.closes[day]);
  if (!extra.length) return primary;
  const closes = { ...other.closes, ...primary.closes };
  const previousDates = { ...primary.previousDates }, reference = { ...primary.reference };
  const sources = { ...primary.sources };
  for (const day of extra) {
    sources[day] = { provider: other.provider, url: other.url };
    delete previousDates[day];
    const before = other.previousDates?.[day];
    if (before && closes[before] === other.closes[before]) previousDates[day] = before;
    if (other.reference?.[day]) reference[day] = other.reference[day];
  }
  for (const day of Object.keys(primary.closes)) {
    if (!primary.closes[previousDates[day]]) delete previousDates[day];
  }
  return { ...primary, closes, previousDates, reference, sources };
}

export function valuePortfolio(positions: Position[], items: Map<string, Security>, fx: FxHistory | null) {
  const fxDate = Object.keys(fx?.rates || {}).sort().at(-1);
  const rate = fxDate && fx ? fx.rates[fxDate] : null;
  const totals: ExtraBalances = { equity: 0, gold: 0, stable: 0, pnl: 0, missingCosts: 0, missingPrices: 0 };
  const rows = positions.map(position => {
    const quote = latestPrice(items.get(position.symbol));
    const price = quote?.value ?? position.manualPrice;
    const multiplier = position.currency === "USD" ? rate : 1;
    const value = price !== null && multiplier !== null ? position.units * price * multiplier : null;
    const pnl = value !== null && position.cost !== null && multiplier !== null ? value - position.cost * multiplier : null;
    if (position.units > 0) {
      if (value === null) totals.missingPrices++;
      else totals[position.bucket] += value;
      if (position.cost === null) totals.missingCosts++;
      if (pnl !== null) totals.pnl += pnl;
    }
    return { position, quote, price, value, pnl };
  });
  return { rows, totals, fxDate, rate };
}

export function reviewSecurity(item: Security | undefined, day: string, units: number, fx: FxHistory | null) {
  const closes = item?.closes || {};
  const dates = Object.keys(closes).filter(date => date <= day).sort();
  const latest = dates.at(-1);
  const price = closes[day] ?? null;
  const prior = item?.previousDates?.[day];
  const comparable = prior && prior < day && Date.parse(day) - Date.parse(prior) <= 15 * 86400000 ? closes[prior] : null;
  const previous = price === null ? null : comparable ?? item?.reference?.[day] ?? null;
  const previousDate = comparable && price !== null ? prior : undefined;
  const change = price !== null && previous ? (price / previous - 1) * 100 : null;
  const local = units > 0 && price !== null && previous ? units * (price - previous) : null;
  let cny = local;
  if (item?.currency === "USD") {
    const before = previousDate && fx?.rates[previousDate], after = fx?.rates[day];
    cny = local !== null && price !== null && previous && before && after ? units * (price * after - previous * before) : null;
  }
  function period(n: number) {
    const start = dates.at(-n - 1);
    if (price === null || !start) return null;
    if (dates.slice(-n).some((date, i) => {
      const before = dates[dates.length - n - 1 + i];
      return item?.previousDates?.[date] !== before || Date.parse(date) - Date.parse(before) > 15 * 86400000;
    })) return null;
    return (price / closes[start] - 1) * 100;
  }
  const week = period(5), month = period(20);
  return { price, latest, previous, previousDate, change, local, cny, week, month };
}

export function trendText(week: number | null, month: number | null) {
  if (week === null || month === null) return "连续可比记录不足，等净值或收盘记录补齐后再判断趋势。";
  if (week === 0 || month === 0) return "有一个周期持平，继续观察后续收盘能否形成持续方向。";
  if (week > 0 && month > 0) return "两个周期都上涨。若后续仍跑赢同类标的，且驱动因素得到新数据支持，上行趋势更有支撑。若相对表现转弱，留意回撤。";
  if (week < 0 && month < 0) return "两个周期都下跌。若相对表现继续走弱，下行压力可能延续。可观察跌幅能否收窄及基本面是否改善。";
  return week > 0 ? "短期反弹，较长周期仍下跌。继续观察反弹能否持续、带动较长周期转强。"
    : "短期回撤，较长周期仍上涨。若回撤扩大并伴随基本面转弱，需要重新评估原有趋势。";
}
