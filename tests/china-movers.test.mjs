import test from "node:test";
import assert from "node:assert/strict";
import { latestChinaMovers, parseChinaMovers, readChinaMovers } from "../lib/china-movers.ts";

const now = Date.parse("2026-12-08T16:00:00+08:00");
const date = "2026-12-08";

function fixture(time = "14:50:00") {
  function list(direction) {
    return Array.from({ length: 20 }, (_, i) => {
      const prefix = direction > 0 ? "sz300" : i === 0 ? "bj920" : "sh600";
      const symbol = prefix + String(i + 1).padStart(3, "0");
      const change = direction * (20 - i);
      return {
        symbol, code: symbol.slice(2), name: "样本" + symbol, trade: String(100 + change),
        changepercent: change, settlement: "100", high: "121", low: "79", amount: 120000, ticktime: time,
      };
    });
  }
  const gainers = list(1), losers = list(-1);
  const quotes = [{ symbol: "sh000001" }, { symbol: "sz399001" }, ...gainers, ...losers].map(row => {
    const fields = [row.name, 101, row.settlement, row.trade, row.high, row.low, 0, 0, 1000, row.amount];
    fields[30] = date;
    fields[31] = time;
    return 'var hq_str_' + row.symbol + '="' + fields.join(",") + '";';
  });
  const parse = () => parseChinaMovers(gainers, losers, "5582", quotes.join("\n"), now);
  return { gainers, losers, quotes, parse };
}

test("Sina leaders include Beijing listings, preserve missing turnover and distinguish intraday from close", () => {
  const { gainers, parse } = fixture();
  gainers[0].turnoverratio = 0;
  const snapshot = parse();
  assert.equal(snapshot.phase, "intraday");
  assert.equal(snapshot.total, 5582);
  assert.equal(snapshot.gainers[0].turnover, 0);
  assert.equal(snapshot.gainers[1].turnover, null);
  assert.equal(snapshot.losers[0].symbol, "bj920001");
  assert.equal(snapshot.losers.length, 20);
  const close = fixture("15:00:03");
  assert.equal(close.parse().phase, "close");
  close.quotes[2] = close.quotes[2].replace(",120,121", ",119,121");
  assert.equal(close.parse(), null);
});

test("mismatched sessions, market identities, clocks and price bases cannot acquire today's date", () => {
  for (const edit of [
    data => data.quotes[1] = data.quotes[1].replace(date, "2026-12-07"),
    data => data.quotes[2] = data.quotes[2].replace(date, "2026-12-07"),
    data => data.gainers[0].code = "600001",
    data => data.gainers[0].ticktime = "11:30:00",
    data => data.gainers[0].settlement = "90",
    data => data.gainers[0].changepercent = 21,
  ]) {
    const data = fixture();
    edit(data);
    assert.equal(data.parse(), null);
  }
});

test("a missing quote truncates the verified prefix without promoting lower-ranked shares", () => {
  const { quotes, parse } = fixture();
  quotes[2 + 12] = "";
  const snapshot = parse();
  assert.equal(snapshot.gainers.length, 12);
  assert.equal(snapshot.gainers.at(-1).symbol, "sz300012");
  assert.equal(snapshot.losers.length, 20);
  snapshot.gainers.reverse();
  assert.equal(readChinaMovers(snapshot, now), null);
});

test("cache selection respects trading timestamps even when an older feed is collected later", () => {
  const intraday = fixture().parse(), close = fixture("15:00:00").parse();
  intraday.checkedAt = new Date(now + 3600000).toISOString();
  assert.equal(latestChinaMovers([null, close, intraday]), close);
  assert.equal(readChinaMovers(intraday, now), null);
  assert.equal(readChinaMovers({ ...close, phase: "intraday" }, now), null);
  assert.equal(readChinaMovers({ ...close, date: "2026-12-06" }, now), null);
});
