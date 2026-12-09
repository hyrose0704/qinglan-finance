import { beijingDay, SGE_DAILY_URL, SGE_DELAYED_URL } from "./domestic-gold.ts";
import { FUND_DISCLOSURE_URL, isCalendarDay } from "./brief-prices.ts";
import { briefHoldingsImpact } from "./brief-holdings.ts";
import { NASDAQ_SOURCE, NASDAQ_SOURCE_URL, type Market } from "./market.ts";
import { dedicatedFund, latestPrice, type Security } from "./portfolio.ts";
import type { Profile } from "./finance.ts";
import type { MorningEdition } from "./morning-brief.ts";

interface FollowUp {
  label: string;
  date: string;
  price: number;
  unit: string;
  url: string;
  change: number | null;
  amount: number | null;
  currency: "USD" | "CNY";
}

// A later quote has a different comparison window from the morning report.
export function afterReview(edition: MorningEdition, market: Market | null, profile: Profile | null,
  items: Map<string, Security>, now: number) {
  const rows: FollowUp[] = [];
  const day = edition.reviewDate;
  const today = beijingDay(now);
  function add(label: string, date: string, price: number, unit: string, url: string,
    previous: number | null | undefined, quantity?: number | null, currency: "USD" | "CNY" = "CNY") {
    if (!isCalendarDay(date) || date <= day || date > today || !Number.isFinite(price) || price <= 0) return;
    const base = previous && Number.isFinite(previous) && previous > 0 ? previous : null;
    rows.push({
      label, date, price, unit, url, currency,
      change: base ? (price / base - 1) * 100 : null,
      amount: base && quantity && quantity > 0 ? (price - base) * quantity : null,
    });
  }
  const value = (id: string, unit: string) =>
    edition.movements.find(row => row.id === id && row.date === day && row.unit === unit)?.value;
  const holdings = profile ? briefHoldingsImpact(profile, edition).rows : [];
  const gold = market?.domesticGold?.quote;
  if (gold) {
    const delayed = gold.kind === "delayed";
    add("Au99.99 " + (delayed ? "延时报价" : "收盘") + (market?.domesticGold?.cached ? "（缓存）" : ""),
      gold.date, gold.price, "元/克", delayed ? SGE_DELAYED_URL : SGE_DAILY_URL,
      value("domestic", "元/克"), holdings.find(row => row.id === "domestic")?.quantity);
  }
  const index = market?.nasdaqSource === NASDAQ_SOURCE && market.histories.nasdaq.at(-1);
  if (index) add("纳指 100 收盘", index.date, index.value, "点", NASDAQ_SOURCE_URL, value("nasdaq", "点"));
  const fund = market?.fund;
  if (fund) add("019442 净值", fund.date, fund.nav, "元/份", FUND_DISCLOSURE_URL,
    value("fund", "元/份"), holdings.find(row => row.id === "fund")?.quantity);
  for (const position of profile?.positions || []) {
    if (position.symbol === dedicatedFund || !position.units) continue;
    const item = items.get(position.symbol);
    const quote = latestPrice(item);
    if (!item || !quote || item.currency !== position.currency || item.kind !== position.kind) continue;
    const unit = item.currency === "USD" ? "美元" : "元";
    add(item.name + (item.kind === "fund" ? " 净值" : " 收盘"), quote.date, quote.value, unit,
      item.sources?.[quote.date]?.url || item.url, item.closes[day], position.units, item.currency);
  }
  return rows;
}
