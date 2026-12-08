import assert from "node:assert/strict";
import { test } from "node:test";
import { portfolioBrief } from "../lib/portfolio-brief.ts";
import { EMPTY_PROFILE } from "../lib/finance.ts";

const day = "2026-12-07", prior = "2026-12-04";
const movement = (id, unit, previousValue, value) => ({ id, unit, date: day, previousDate: prior, previousValue, value });
const edition = { reviewDate: day, movements: [
  movement("domestic", "元/克", 800, 803), movement("fund", "元/份", 2, 1.5),
  { ...movement("nasdaq", "点", 100, 99), change: -1 },
] };
const dollar = { symbol: "AAPL", name: "苹果", kind: "stock", currency: "USD", units: 2 };
const fund = { symbol: "fund019442", name: "纳指基金", kind: "fund", currency: "CNY", units: 0 };
const watch = { symbol: "sh600519", name: "茅台", kind: "stock", currency: "CNY", units: 0 };
const profile = { ...EMPTY_PROFILE, goldGrams: 2, fundUnits: 20, filledFields: ["goldGrams", "fundUnits"], positions: [dollar, fund, watch] };
const prices = new Map([
  [dollar.symbol, { ...dollar, peer: "XLK", previousDates: { [day]: prior }, closes: { [prior]: 100, [day]: 105, "2026-12-08": 300 } }],
  ["XLK", { symbol: "XLK", name: "科技", currency: "USD", previousDates: { [day]: prior }, closes: { [prior]: 100, [day]: 102 } }],
  [fund.symbol, { ...fund, previousDates: { [day]: prior }, closes: { [prior]: 4, [day]: 12 } }],
]);
const fx = { rates: { [prior]: 7, [day]: 6.5, "2026-12-08": 8 } };

test("archived edition uses current units, both dated FX rates and the archived 019442 NAV exactly once", () => {
  const report = portfolioBrief(profile, edition, prices, prices, fx);
  const [stock, nav, watched] = report.rows;
  assert.equal(stock.quote.local, 10);
  assert.equal(stock.cny, -35);
  assert.equal(stock.priceEffect, 70);
  assert.equal(stock.fxEffect, -105);
  assert.equal(stock.peer.spread.toFixed(2), "3.00");
  assert.equal(nav.quote.price, 1.5);
  assert.equal(nav.peer.change, -1);
  assert.equal(nav.cny, -10);
  assert.equal(watched.cny, null);
  assert.equal(report.amount, 6 - 10 - 35);
  assert.deepEqual(report.missing, []);
});

test("missing FX keeps the dollar result, excludes its CNY impact, and mismatched benchmark dates suppress the spread", () => {
  const directory = new Map(prices).set("XLK", { ...prices.get("XLK"), previousDates: { [day]: "2026-12-03" }, closes: { "2026-12-03": 100, [day]: 102 } });
  const report = portfolioBrief(profile, edition, prices, directory, { rates: { [day]: 7 } });
  assert.equal(report.rows[0].quote.local, 10);
  assert.equal(report.rows[0].peer.change, null);
  assert.equal(report.rows[0].peer.spread, null);
  assert.equal(report.amount, -4);
  assert.deepEqual(report.missing, [dollar.name]);
});

test("no unrelated date, manual fallback, undated reference or later NAV can fill an archived gap", () => {
  const items = new Map(prices).set(watch.symbol, { ...watch, closes: { [day]: 50 }, previousDates: {}, reference: { [day]: 47 } });
  const report = portfolioBrief({ ...profile, positions: [fund, { ...watch, units: 3 }, { ...dollar, manualPrice: 100 }] },
    { ...edition, movements: [] }, new Map(items).set(dollar.symbol, { ...dollar, closes: { [prior]: 90 } }), prices, fx);
  assert.equal(report.rows[0].quote.price, null);
  assert.equal(report.rows[1].quote.local, 9);
  assert.equal(report.rows[1].cny, null);
  assert.equal(report.rows[2].quote.price, null);
  assert.equal(report.missing.length, 4);
  assert.equal(report.amount, null);
});

test("an explicitly empty portfolio is zero, while unknown quantities never imply a complete zero", () => {
  const empty = { ...EMPTY_PROFILE, positions: [watch] };
  assert.equal(portfolioBrief(empty, edition, prices, prices, null).amount, null);
  const confirmed = { ...empty, filledFields: ["goldGrams", "fundUnits"] };
  assert.equal(portfolioBrief(confirmed, edition, prices, prices, null).amount, 0);
});

test("an index fund can use its named index for context if both dates match", () => {
  const holding = { ...fund, name: "示例沪深 300 指数基金", symbol: "fund123456", units: 10 };
  const items = new Map([[holding.symbol, { ...holding, closes: { [prior]: 1, [day]: 1.02 }, previousDates: { [day]: prior } }]]);
  const directory = new Map([["sh000300", { name: "沪深300", symbol: "sh000300", currency: "CNY",
    closes: { [prior]: 100, [day]: 101 }, previousDates: { [day]: prior } }]]);
  const report = portfolioBrief({ ...profile, positions: [holding] }, edition, items, directory, null);
  assert.equal(report.rows[0].peer.name, "沪深300");
  assert.equal(report.rows[0].peer.spread.toFixed(2), "1.00");
});
