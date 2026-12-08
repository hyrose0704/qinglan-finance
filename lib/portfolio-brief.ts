import { briefHoldingsImpact } from "./brief-holdings.ts";
import type { Profile } from "./finance.ts";
import type { FxHistory } from "./fx-history.ts";
import type { MorningEdition } from "./morning-brief.ts";
import { dedicatedFund, reviewSecurity, type Security } from "./portfolio.ts";

type Review = ReturnType<typeof reviewSecurity>;

// The fixed fund already has an archived NAV and a holding line. Only supplement
// its longer windows when the history agrees with both archived endpoints.
function archivedFund(edition: MorningEdition, history: Review) {
  const move = edition.movements.find(m => m.id === "fund" && m.date === edition.reviewDate && m.unit === "元/份");
  const price = move?.value ?? null;
  const prior = move?.previousDate;
  const previous = price && prior && prior < edition.reviewDate ? move?.previousValue ?? null : null;
  const matches = price !== null && previous !== null && history.price === price && history.previous === previous && history.previousDate === prior;
  return {
    price, previous, previousDate: previous ? prior : undefined, latest: undefined,
    change: price && previous ? (price / previous - 1) * 100 : null,
    week: matches ? history.week : null, month: matches ? history.month : null, local: null, cny: null,
  };
}

// Name matches supply context only. A fund's contractual benchmark can differ.
const indexNames = [
  ["沪深300", "sh000300"], ["中证500", "sh000905"], ["中证1000", "sh000852"],
  ["中证A500", "sh000510"], ["科创50", "sh000688"], ["上证50", "sh000016"],
  ["创业板50", "sz399673"], ["创业板指", "sz399006"],
];

function comparison(item: Security | undefined, symbol: string, quote: Pick<Review, "previousDate" | "change">, edition: MorningEdition, directory: Map<string, Security>) {
  const name = item && !item.peer && ["fund", "etf"].includes(item.kind) ? item.name.replace(/\s/g, "").toUpperCase() : "";
  if (symbol === dedicatedFund || /纳指|纳斯达克100|NASDAQ100/.test(name)) {
    const nasdaq = edition.movements.find(m => m.id === "nasdaq");
    if (!nasdaq) return null;
    const aligned = nasdaq.date === edition.reviewDate && !!quote.previousDate && nasdaq.previousDate === quote.previousDate;
    return { name: nasdaq.name, url: nasdaq.url, change: aligned ? nasdaq.change : null, spread: null, overseas: true };
  }
  const code = item?.peer || indexNames.find(([label]) => name.includes(label))?.[1];
  const peer = code && directory.get(code);
  if (!peer || peer.symbol === symbol) return null;
  const ref = reviewSecurity(peer, edition.reviewDate, 0, null);
  const aligned = !!quote.previousDate && quote.previousDate === ref.previousDate;
  const change = aligned ? ref.change : null;
  const spread = quote.change !== null && change !== null && item?.currency === peer.currency ? quote.change - change : null;
  return { name: peer.name, url: peer.url, change, spread, overseas: false };
}

export function portfolioBrief(profile: Profile, edition: MorningEdition, items: Map<string, Security>, directory: Map<string, Security>, fx: FxHistory | null) {
  const fixed = briefHoldingsImpact(profile, edition).rows;
  const fund = edition.movements.find(row => row.id === "fund");
  const rows = (profile.positions || []).map(position => {
    const { symbol, units } = position;
    const item = items.get(symbol);
    const dedicated = symbol === dedicatedFund;
    const history = reviewSecurity(item, edition.reviewDate, dedicated ? 0 : units, fx);
    const quote = dedicated ? archivedFund(edition, history) : history;
    const peer = comparison(item, symbol, quote, edition, directory);
    const cny = dedicated ? fixed.find(row => row.id === "fund")!.amount : quote.previousDate ? quote.cny : null;
    const priorRate = quote.previousDate && fx?.rates[quote.previousDate];
    const priceEffect = position.currency === "USD" && cny !== null && quote.local !== null && priorRate
      ? quote.local * priorRate : null;
    const fxEffect = priceEffect !== null && cny !== null ? cny - priceEffect : null;
    const source = item?.sources?.[edition.reviewDate] || item;
    return { position, item, dedicated, quote, peer, cny, priceEffect, fxEffect,
      url: dedicated ? fund?.url : source?.url, provider: dedicated ? fund?.source : source?.provider };
  });
  const held = rows.filter(row => !row.dedicated && row.position.units > 0);
  const missing = [
    ...fixed.filter(row => row.amount === null).map(row => row.name),
    ...held.filter(row => row.cny === null).map(row => row.position.name),
  ];
  const amounts = [...fixed.filter(row => row.state === "estimated").map(row => row.amount), ...held.map(row => row.cny)]
    .filter((n): n is number => n !== null);
  const amount = amounts.length || !missing.length ? amounts.reduce((sum, n) => sum + n, 0) : null;
  return { rows, amount, missing };
}
