import test from "node:test";
import assert from "node:assert/strict";
import { NASDAQ_SOURCE_URL, normalizeIndexQuote, parseNasdaqCloses, withNasdaqCloses } from "../lib/market.ts";
import { parseNdxKline, mergeNdxHistory } from "../lib/ndx.ts";
import { buildMorningEdition, readBriefArchive, reconcileNasdaq } from "../lib/morning-brief.ts";

const now = Date.parse("2026-12-08T05:00:00Z");
const klines = ["2026-12-04,27119.58,26895.39,27274.09,26791.54", "2026-12-07,26565.42,26454.18,26635.73,26342.65", "2026-12-08,26000,26000,26000,26000"];
const payload = (code, market = 100) => ({ data: { code, market, klines } });
const closes = parseNdxKline(payload("NDX100"), now);
const csv = "observation_date,NASDAQ100\r\n2026-12-04,26895.390\r\n2026-12-07,26454.180\r\n";
const empty = { quotes: [], errors: [], histories: { gold: [], nasdaq: [] } };
const stamp = new Date(now).toISOString();

test("FRED checks the series identity, skips blank holidays and rejects ambiguous closes", () => {
  const read = input => parseNasdaqCloses(input, "2026-12-07");
  assert.deepEqual(read(csv + "2026-12-08,28000\n"), closes);
  assert.deepEqual(read(csv.replace("2026-12-04", "2026-11-26,\n2026-11-27,.\n2026-12-04")), closes);
  assert.deepEqual(read(csv.replace("NASDAQ100", "NASDAQCOM")), []);
  assert.deepEqual(read(csv + "2026-12-07,23826.04"), []);
  assert.deepEqual(read(csv.replace("26895.390", "bad")), []);
  assert.deepEqual(withNasdaqCloses(empty, csv + "2026-12-08,28000", stamp, []).histories.nasdaq, closes);
});

test("failed and lagging polls retain dated FRED closes, and same-day revisions win", () => {
  const first = withNasdaqCloses(empty, csv, stamp, []);
  const later = new Date(now + 60000).toISOString();
  for (const input of ["", "observation_date,NASDAQ100\n2026-12-03,27000\n2026-12-04,26895.39"]) {
    const cached = withNasdaqCloses(empty, input, later, [first]);
    assert.equal(cached.nasdaqFetchedAt, stamp);
    assert.deepEqual(cached.histories.nasdaq, closes);
    assert.equal(cached.quotes[0].change.toFixed(2), "-1.64");
  }
  assert.equal(withNasdaqCloses(empty, csv.replace("26454.180", "26455"), later, [first]).quotes[0].value, 26455);
});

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
  const market = withNasdaqCloses(empty, csv, stamp, []);
  assert.equal(normalizeIndexQuote(market).quotes.find(q => q.id === "nasdaq").value, 26454.18);
  const discarded = normalizeIndexQuote({ ...market, nasdaqSource: undefined, histories: { gold: [], nasdaq: legacy } });
  assert.deepEqual(discarded.histories.nasdaq, []);
  assert.equal(discarded.quotes.some(q => q.id === "nasdaq"), false);
  const old = buildMorningEdition({ now, domestic: null, spot: [], nasdaq: legacy, dxy: [], news: [], sources: [] });
  const original = old.movements.find(m => m.id === "nasdaq");
  original.url = "https://quote.eastmoney.com/gb/zsNDX.html";
  const migrated = reconcileNasdaq({ version: 1, editions: [old] }, closes, now + 1000);
  const fixed = readBriefArchive(migrated, now + 1000).editions[0];
  const row = fixed.movements.find(m => m.id === "nasdaq");
  assert.equal(row.url, NASDAQ_SOURCE_URL); assert.equal(row.value, 26454.18); assert.equal(row.previousValue, 26895.39);
  assert.equal(row.change.toFixed(2), "-1.64");
  assert.equal(fixed.cutoff, old.cutoff);
  assert.equal(fixed.generatedAt, old.generatedAt);
  assert.deepEqual(fixed.news, old.news);
  assert.match(fixed.overview, /1\.64%/);
  assert.match(fixed.analysis[2].text, /1\.64%/);
  assert.deepEqual(reconcileNasdaq(migrated, closes, now + 2000), migrated);
  assert.deepEqual(reconcileNasdaq(migrated, [], now + 2000), migrated);
  assert.equal(reconcileNasdaq({ version: 1, editions: [old] }, [], now + 1000)
    .editions[0].movements.find(m => m.id === "nasdaq").value, null);
});
