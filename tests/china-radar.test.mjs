import test from "node:test";
import assert from "node:assert/strict";
import { chinaClosedThrough, chinaUniverse, parseChinaHistory } from "../lib/china-radar.ts";
import { readRadar, radarRows } from "../lib/market-radar.ts";

const before = Date.parse("2026-12-08T15:14:59+08:00");
const after = before + 1000;
const rows = [["2026-12-07", "3600", "3600.62"], ["2026-12-08", "3600", "3640.18"]];
function history(stamp = "20261208150000", day = rows) {
  const quote = ["1", "上证指数", "000001", "3640.18"];
  quote[30] = stamp;
  return { code: 0, data: { sh000001: { day, qt: { sh000001: quote } } } };
}

test("Shanghai and Shenzhen duplicate numeric codes remain distinct and all peers are available", () => {
  const names = new Map(chinaUniverse.map(item => [item.symbol, item.name]));
  assert.equal(names.size, chinaUniverse.length);
  assert.equal(names.get("sh000001"), "上证指数");
  assert.equal(names.get("sz000001"), "平安银行");
  for (const item of chinaUniverse) {
    assert.ok(names.has(item.peer));
    assert.notEqual(item.peer, item.symbol);
    assert.equal(item.url, "https://gu.qq.com/" + item.symbol);
  }
  assert.equal(parseChinaHistory(history(), "sz000001", after), null);
  for (const [field, value] of [[0, "51"], [2, "000300"]]) {
    const wrong = history();
    wrong.data.sh000001.qt.sh000001[field] = value;
    assert.equal(parseChinaHistory(wrong, "sh000001", after), null);
  }
});

test("Shanghai waits for the publication buffer and a matching final source quote", () => {
  assert.equal(chinaClosedThrough(before), "2026-12-07");
  assert.equal(chinaClosedThrough(after), "2026-12-08");
  const previous = { "2026-12-07": 3600.62 };
  assert.deepEqual(parseChinaHistory(history(), "sh000001", before).closes, previous);
  assert.deepEqual(parseChinaHistory(history("20261208145959"), "sh000001", after).closes, previous);
  const mismatch = history();
  mismatch.data.sh000001.qt.sh000001[3] = "3640.20";
  assert.deepEqual(parseChinaHistory(mismatch, "sh000001", after).closes, previous);
  assert.deepEqual(parseChinaHistory(history(), "sh000001", after).closes, { ...previous, "2026-12-08": 3640.18 });
});

test("bad dates, holidays without quotes and conflicting records cannot create returns", () => {
  const extra = [["2026-12-06", "0", "1"], ["2026-11-31", "0", "1"], ["2026-11-30", "0", "-"]];
  const series = parseChinaHistory(history(undefined, [...extra, ...rows]), "sh000001", after);
  assert.equal(Object.keys(series.closes).length, 2);
  const conflict = history(undefined, [...rows, ["2026-12-07", "3600", "3500"]]);
  assert.equal(parseChinaHistory(conflict, "sh000001", after), null);
});

test("A-share snapshots rank against domestic trading dates even before the US opens", () => {
  const index = parseChinaHistory(history(), "sh000001", after);
  const snapshot = { checkedAt: index.collectedAt, series: [index] };
  const checked = readRadar(snapshot, after, chinaUniverse, chinaClosedThrough);
  assert.equal(readRadar(snapshot, after), null);
  const { rows: ranked } = radarRows(checked, chinaUniverse);
  assert.equal(ranked[0].change(1).toFixed(2), "1.10");
  assert.equal(ranked[0].change(5), null);
});

test("a historical brief uses only that session and earlier closes, with no weekend substitution", () => {
  const index = parseChinaHistory(history(), "sh000001", after);
  index.closes["2026-12-04"] = 3500;
  const snapshot = { checkedAt: index.collectedAt, series: [index] };
  const monday = radarRows(snapshot, chinaUniverse, "2026-12-07");
  assert.deepEqual(monday.dates, ["2026-12-04", "2026-12-07"]);
  assert.equal(monday.rows[0].close, 3600.62);
  assert.equal(monday.rows[0].change(1), (3600.62 / 3500 - 1) * 100);
  assert.deepEqual(radarRows(snapshot, chinaUniverse, "2026-12-06").rows, []);
});
