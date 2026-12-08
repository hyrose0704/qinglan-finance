import test from "node:test";
import assert from "node:assert/strict";
import { marketMethods } from "../lib/market-methods.ts";

const date = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
function sample(values, spacing = 1) {
  const closes = {}, previousDates = {};
  values.forEach((price, i) => {
    closes[date(i * spacing)] = price;
    if (i) previousDates[date(i * spacing)] = date((i - 1) * spacing);
  });
  return { kind: "stock", closes, previousDates };
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " vs " + expected);
const prices = Array.from({ length: 21 }, (_, i) => i % 2 ? 110 : 100);

test("review date excludes future prices, drawdown requires the peak to precede the low", () => {
  const item = sample([80, 120, 90, 140, 130, 10000]);
  const result = marketMethods(item, date(4), 20);
  assert.equal(result.last.price, 130);
  near(result.interval, 130 / 80 - 1);
  near(result.drawdown.worst, 0.25);
  near(result.drawdown.current, 1 - 130 / 140);
  assert.equal(result.drawdown.peak.date, date(1));
  assert.equal(result.drawdown.trough.date, date(2));
  assert.equal(result.short, 112);
  assert.equal(result.long, null);
  assert.equal(result.annual, null);
  assert.deepEqual(result.scenarios, []);
  assert.equal(marketMethods(item, date(-1), 20), null);
});

test("sample log volatility, square root scaling and native currency amounts use the same end value", () => {
  const item = { ...sample(prices), kind: "fund" };
  const result = marketMethods(item, date(20), 7.5);
  const sigma = Math.log(1.1) * Math.sqrt(20 / 19);
  near(result.annual, sigma * Math.sqrt(252));
  near(result.long, 105);
  assert.deepEqual(result.scenarios.map(s => s.periods), [1, 5]);
  for (const s of result.scenarios) {
    near(s.down.change, Math.expm1(-sigma * Math.sqrt(s.periods)));
    near(s.up.price, 100 * Math.exp(sigma * Math.sqrt(s.periods)));
    near(s.down.impact, 750 * s.down.change);
    near(s.up.impact, 7.5 * (s.up.price - 100));
  }
});

test("undated references, missing links, invalid prices and skipped observations break the window", () => {
  const item = sample(prices);
  item.reference = { [date(20)]: 110 };
  delete item.previousDates[date(20)];
  const lastOnly = marketMethods(item, date(20), 1);
  assert.equal(lastOnly.count, 0);
  assert.equal(lastOnly.drawdown, null);
  item.previousDates[date(20)] = date(18);
  assert.equal(marketMethods(item, date(20), 1).count, 0);
  item.previousDates[date(20)] = date(19);
  item.closes[date(12)] = 0;
  assert.equal(marketMethods(item, date(20), 1).count, 7);
  assert.equal(marketMethods(sample(prices, 16), date(320), 1).count, 0);
});

test("delayed or sparse data never produce live position scenarios", () => {
  const delayed = marketMethods(sample(prices), date(21), 2);
  assert.equal(delayed.stale, true);
  assert.equal(delayed.scenarios.length, 0);
  const sparse = marketMethods(sample(prices, 7), date(140), 2);
  assert.equal(sparse.sparse, true);
  assert.equal(sparse.annual, null);
});

test("limits to 20 returns, handles flat prices and excludes index or watch-only position amounts", () => {
  const item = sample([1, ...Array(21).fill(5)]);
  const result = marketMethods(item, date(21), 0);
  assert.equal(result.count, 20);
  assert.equal(result.annual, 0);
  assert.equal(result.drawdown.worst, 0);
  assert.equal(result.scenarios[0].up.impact, null);
  const index = marketMethods({ ...item, kind: "index" }, date(21), 500);
  assert.equal(index.scenarios[1].down.impact, null);
});
