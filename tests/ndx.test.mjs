import test from "node:test";
import assert from "node:assert/strict";
import { buildMarket, normalizeIndexQuote } from "../lib/market.ts";
import { NDX_URL, parseNdxKline, mergeNdxHistory } from "../lib/ndx.ts";
import { buildMorningEdition, readBriefArchive, reconcileBriefNdx } from "../lib/morning-brief.ts";

const now = Date.parse("2026-12-08T05:00:00Z");
const klines = ["2026-12-04,27119.58,26895.39,27274.09,26791.54", "2026-12-07,26565.42,26454.18,26635.73,26342.65", "2026-12-08,26000,26000,26000,26000"];
const payload = (code, market = 100) => ({ data: { code, market, klines } });
const closes = parseNdxKline(payload("NDX100"), now);

test("only Eastmoney NDX100 market 100 daily closes are used", () => {
  assert.deepEqual(parseNdxKline(payload("NDX"), now), []);
  assert.deepEqual(parseNdxKline(payload("NDX100", 105), now), []);
  assert.deepEqual(closes, [{ date: "2026-12-04", value: 26895.39 }, { date: "2026-12-07", value: 26454.18 }]);
  assert.equal(parseNdxKline(payload("NDX100"), Date.parse("2026-12-07T22:14:59Z")).at(-1).date, "2026-12-04");
  assert.equal(parseNdxKline(payload("NDX100"), Date.parse("2026-12-07T22:15:00Z")).at(-1).date, "2026-12-07");
  assert.equal(mergeNdxHistory([{ date: "2026-12-07", value: 26400 }], closes).at(-1).value, 26454.18);
});

test("chart rejects legacy cache, and archived brief repairs only index-derived fields", () => {
  const legacy = [{ date: "2026-12-04", value: 24186.78 }, { date: "2026-12-07", value: 23826.04 }];
  const market = buildMarket({ sina: "", gold: null, nasdaq: closes, fund: null, fetchedAt: new Date(now).toISOString() });
  assert.equal(normalizeIndexQuote(market).quotes.find(q => q.id === "nasdaq").value, 26454.18);
  const discarded = normalizeIndexQuote({ ...market, ndxSource: undefined, histories: { gold: [], nasdaq: legacy } });
  assert.deepEqual(discarded.histories.nasdaq, []);
  assert.equal(discarded.quotes.some(q => q.id === "nasdaq"), false);
  const old = buildMorningEdition({ now, domestic: null, spot: [], nasdaq: legacy, dxy: [], news: [], sources: [] });
  const original = old.movements.find(m => m.id === "nasdaq");
  original.url = "https://quote.eastmoney.com/gb/zsNDX.html";
  const migrated = reconcileBriefNdx({ version: 1, editions: [old] }, closes, now + 1000);
  const fixed = readBriefArchive(migrated, now + 1000).editions[0];
  const row = fixed.movements.find(m => m.id === "nasdaq");
  assert.equal(row.url, NDX_URL); assert.equal(row.value, 26454.18); assert.equal(row.previousValue, 26895.39);
  assert.equal(row.change.toFixed(2), "-1.64");
  assert.equal(fixed.cutoff, old.cutoff);
  assert.equal(fixed.generatedAt, old.generatedAt);
  assert.deepEqual(fixed.news, old.news);
  assert.match(fixed.overview, /1\.64%/);
  assert.match(fixed.analysis[2].text, /1\.64%/);
  assert.deepEqual(reconcileBriefNdx(migrated, closes, now + 2000), migrated);
  assert.deepEqual(reconcileBriefNdx(migrated, [], now + 2000), migrated);
  assert.equal(reconcileBriefNdx({ version: 1, editions: [old] }, [], now + 1000)
    .editions[0].movements.find(m => m.id === "nasdaq").value, null);
});
