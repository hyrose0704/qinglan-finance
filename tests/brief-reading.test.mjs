import { test } from "node:test";
import assert from "node:assert/strict";
import { matchBriefReadings } from "../lib/brief-reading.ts";
import { afterReview } from "../lib/brief-followup.ts";
import { NASDAQ_SOURCE } from "../lib/market.ts";
import { EMPTY_PROFILE } from "../lib/finance.ts";

const edition = {
  reviewDate: "2026-12-07",
  cutoff: "2026-12-08T01:00:00Z",
  movements: [
    { id: "domestic", unit: "元/克", value: 700, date: "2026-12-07" },
    { id: "fund", unit: "元/份", value: 2, date: "2026-12-06" },
  ],
};

test("match by topic before general background, omit duplicate, old and late research in archived editions", () => {
  const gold = { lessonId: "gold-premium" };
  const fx = { lessonId: "fx-attribution" };
  const fund = { lessonId: "tracking-difference" };
  const source = { publishedAt: edition.cutoff, firstSeenAt: edition.cutoff, lessonId: "fx-attribution" };
  const snapshot = { items: [
    { ...source, url: "late", firstSeenAt: "2026-12-08T01:00:01Z" },
    { ...source, url: "currency" },
    { ...source, url: "policy", lessonId: "policy-surprise" },
    { ...source, url: "old", publishedAt: "2026-07-01T00:00:00Z" },
  ] };
  const matched = matchBriefReadings(snapshot, edition, [gold, fx, fund]);
  assert.equal(matched.get(fx).url, "currency");
  assert.equal(matched.get(gold).url, "policy");
  assert.equal(matched.has(fund), false);
  assert.equal(matchBriefReadings(null, edition, [gold]).size, 0);
});

test("a CPI release can change background reading only in its own news window", () => {
  const card = { asset: "gold", lessonId: "gold-premium" };
  const snapshot = { items: [{ lessonId: "inflation-base", publishedAt: edition.cutoff, firstSeenAt: edition.cutoff, url: "cpi" }] };
  const news = [{ sourceId: "cpi", topics: ["rates"], publishedAt: edition.cutoff }];
  assert.equal(matchBriefReadings(snapshot, { ...edition, news }, [card]).get(card).url, "cpi");
  news[0].publishedAt = "2026-12-08T01:01:00Z";
  assert.equal(matchBriefReadings(snapshot, { ...edition, news }, [card]).size, 0);
});

test("later quotes keep dates and original currency, respect missing bases, hidden quantities and market source", () => {
  const now = Date.parse("2026-12-09T02:00:00Z");
  const market = {
    domesticGold: { quote: { date: "2026-12-08", kind: "delayed", price: 704 } },
    fund: { date: "2026-12-08", nav: 2.1 },
    nasdaqSource: NASDAQ_SOURCE,
    histories: { nasdaq: [{ date: "2026-12-10", value: 100 }] },
  };
  const stock = { symbol: "ABC", kind: "stock", currency: "USD", units: 4, name: "Test" };
  const items = new Map([["ABC", { ...stock, closes: { "2026-12-07": 30, "2026-12-08": 28 } }]]);
  const profile = { ...EMPTY_PROFILE, goldGrams: 10, fundUnits: 100, filledFields: ["goldGrams", "fundUnits"],
    positions: [stock, { ...stock, symbol: "fund019442" }] };
  const rows = afterReview(edition, market, profile, items, now);
  assert.equal(rows.length, 3);
  assert.match(rows[0].label, /延时/);
  assert.equal(rows[0].amount, 40);
  assert.equal(rows[1].change, null);
  assert.equal(rows[1].amount, null);
  assert.equal(rows[2].amount, -8);
  assert.equal(rows[2].currency, "USD");
  const hidden = afterReview(edition, market, null, items, now);
  assert.equal(hidden.length, 2);
  assert.ok(hidden.every(row => row.amount === null));
  market.histories.nasdaq[0].date = "2026-12-08";
  assert.equal(afterReview(edition, market, null, items, now).length, 3);
  assert.equal(afterReview(edition, { ...market, nasdaqSource: undefined }, null, items, now).length, 2);
});
