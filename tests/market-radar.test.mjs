import test from "node:test";
import assert from "node:assert/strict";
import { closedThrough, mergeRadar, parseHistory, radarRows, readRadar, sectorPerformance, universe } from "../lib/market-radar.ts";

const now = Date.parse("2026-12-08T01:00:00Z");
const collectedAt = new Date(now).toISOString();
const series = (symbol, closes) => ({ symbol, closes, collectedAt });
const history = (...rows) => ({ data: { symbol: "NVDA", tradesTable: { rows } } });

test("daily observations wait for the New York close in summer and winter", () => {
  assert.equal(closedThrough(Date.parse("2026-07-06T20:59:59Z")), "2026-07-05");
  assert.equal(closedThrough(Date.parse("2026-07-06T21:00:00Z")), "2026-07-06");
  assert.equal(closedThrough(Date.parse("2026-12-07T21:59:59Z")), "2026-12-06");
  assert.equal(closedThrough(now), "2026-12-07");
});

test("Nasdaq history requires the requested symbol and valid dated closes", () => {
  const data = history(
    { date: "12/08/2026", close: "$222.20" },
    { date: "12/07/2026", close: "$1,002.50" },
    { date: "12/06/2026", close: "1000" },
    { date: "12/04/2026", close: "1000.00" },
    { date: "12/03/2026", close: "N/A" },
    { date: "02/30/2026", close: "$20" },
  );
  assert.deepEqual(parseHistory(data, "NVDA", now).closes, { "2026-12-07": 1002.5, "2026-12-04": 1000 });
  assert.equal(parseHistory(data, "QQQ", now), null);
  data.data.tradesTable.rows.push({ date: "12/07/2026", close: "120" });
  assert.equal(parseHistory(data, "NVDA", now), null);
});

test("ranking excludes old sessions and never shifts missing comparison dates", () => {
  const snapshot = mergeRadar([
    series("SPY", { "2026-12-03": 90, "2026-12-04": 100, "2026-12-07": 98 }),
    series("NVDA", { "2026-12-03": 10, "2026-12-07": 15 }),
    series("QQQ", { "2026-12-04": 500 }),
    series("SPY", { "2026-12-04": 999 }),
  ], now);
  const { rows } = radarRows(readRadar(snapshot, now));
  assert.deepEqual(rows.map(row => row.symbol), ["SPY", "NVDA"]);
  assert.equal(rows[0].change(1).toFixed(2), "-2.00");
  assert.equal(rows[1].change(1), null);
  assert.equal(rows[0].change(20), null);
  assert.equal(rows[1].range, null);
});

test("twenty-session performance uses 21 closes and a separate trailing 20-close range", () => {
  const closes = {};
  for (let time = Date.parse("2026-10-01"); time <= Date.parse("2026-12-07"); time += 86400000) {
    const date = new Date(time);
    if (![0, 6].includes(date.getUTCDay())) closes[date.toISOString().slice(0, 10)] = 100 + Object.keys(closes).length;
  }
  const { rows: [row], dates } = radarRows(mergeRadar([series("QQQ", closes)], now));
  assert.equal(dates.length, 21);
  assert.equal(row.change(20), (row.close / (row.close - 20) - 1) * 100);
  assert.equal(row.change(5), (row.close / (row.close - 5) - 1) * 100);
  assert.deepEqual(row.range, { low: row.close - 19, high: row.close, mean: row.close - 9.5 });
});

test("all comparison funds are tracked and invalid snapshots stay unavailable", () => {
  assert.equal(new Set(universe.map(item => item.symbol)).size, universe.length);
  assert.ok(universe.every(item => universe.some(peer => peer.symbol === item.peer && peer.symbol !== item.symbol)));
  assert.equal(readRadar({ checkedAt: collectedAt, series: [series("QQQ", { "2026-12-07": null })] }, now), null);
  assert.equal(readRadar({ checkedAt: collectedAt, series: [series("QQQ", { "2026-12-09": 1 })] }, now), null);
});

test("sector breadth counts flat observations and excludes stocks and missing returns", () => {
  const pair = (symbol, close) => series(symbol, { "2026-12-04": 100, "2026-12-07": close });
  const snapshot = mergeRadar([pair("XLK", 103), pair("XLE", 99), pair("XLF", 100),
    pair("NVDA", 120), series("XLV", { "2026-12-07": 98 })], now);
  const { rows } = radarRows(snapshot);
  const result = sectorPerformance(rows, 1);
  assert.deepEqual([result.total, result.up, result.flat, result.down], [3, 1, 1, 1]);
  assert.equal(result.first.symbol, "XLK");
  assert.equal(result.last.symbol, "XLE");
  assert.equal(sectorPerformance(rows, 5).total, 0);
});
