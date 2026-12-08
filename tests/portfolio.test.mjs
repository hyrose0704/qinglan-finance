import { test } from "node:test";
import assert from "node:assert/strict";
import { trackedSecurities, searchSecurities, valuePortfolio, reviewSecurity, trendText, withFallback } from "../lib/portfolio.ts";
import { readPositions } from "../lib/positions.ts";
import { parseEcb } from "../lib/fx-history.ts";
import { calculate, EMPTY_PROFILE } from "../lib/finance.ts";

test("search accepts exchange codes, ambiguous six-digit codes, names and US tickers", () => {
  const directory = trackedSecurities(null, null);
  directory.set("fund000001", { symbol: "fund000001", name: "华夏成长混合" });
  assert.deepEqual(new Set(searchSecurities(directory, "000001").slice(0, 3).map(i => i.symbol)), new Set(["sh000001","sz000001","fund000001"]));
  assert.equal(searchSecurities(directory, " SH000001 ")[0].kind, "index");
  assert.equal(searchSecurities(directory, "茅 台")[0].symbol, "sh600519");
  assert.equal(searchSecurities(directory, "aapl")[0].name, "苹果");
  assert.deepEqual(searchSecurities(directory, " "), []);
  for (const item of directory.values()) {
    if (item.currency) readPositions([{ ...item, units: 0, cost: null, manualPrice: null, bucket: "equity" }]);
  }
});

test("watch-only is excluded, missing cost stays unknown, manual fallback is valued once and cannot fill a morning gap", () => {
  const positions = [
    { symbol:"AAA", units:2, currency:"USD", manualPrice:1, cost:15, bucket:"equity" },
    { symbol:"BBB", units:0, currency:"USD", cost:null, manualPrice:null, bucket:"equity" },
    { symbol:"fund000001", units:50, currency:"CNY", manualPrice:2, cost:null, bucket:"stable" },
    { symbol:"sh600519", units:3, currency:"CNY", manualPrice:null, cost:100, bucket:"equity" },
  ];
  const items = new Map([["AAA", { closes: { "2026-12-04":10 } }]]);
  const { totals, rows } = valuePortfolio(positions, items, { rates: { "2026-12-04":7 } });
  assert.deepEqual(totals, { equity:140, gold:0, stable:100, pnl:35, missingPrices:1, missingCosts:1 });
  assert.equal(rows[2].pnl,null);
  assert.equal(rows[3].value,null);
  assert.equal(valuePortfolio(positions, items, null).totals.missingPrices,2);
  const balances = calculate({ ...EMPTY_PROFILE, positions, cash:500, fundUnits:10, fundPrice:3 },{ extra:totals });
  assert.equal(balances.total,770);
  assert.equal(balances.freeCash,500);
  assert.equal(balances.equityAssets,170);
  assert.equal(reviewSecurity(undefined,"2026-12-04",50,null).cny,null);
});

test("a missing market session breaks both daily and multi-session comparisons", () => {
  const closes = { "2026-12-01":10, "2026-12-02":11, "2026-12-03":12, "2026-12-04":12, "2026-12-07":14, "2026-12-08":15 };
  const msft = { symbol:"MSFT", closes };
  const intact = trackedSecurities(null,{series:[msft]}).get("MSFT");
  assert.equal(reviewSecurity(intact,"2026-12-08",1,null).week,50);
  const sparse = { ...closes };
  delete sparse["2026-12-07"];
  const gap = trackedSecurities(null,{series:[msft,{symbol:"AAPL",closes:sparse}]}).get("AAPL");
  const result = reviewSecurity(gap,"2026-12-08",1,null);
  assert.equal(result.change,null);
  assert.equal(result.week,null);
  assert.equal(reviewSecurity(gap,"2026-12-06",1,null).latest,"2026-12-04");
  assert.equal(reviewSecurity({closes},"2026-12-08",1,null).change,null);
  assert.match(trendText(null,null),/不足/);
});

test("a supplementary price keeps its own source and never joins conflicting endpoints", () => {
  const first = { symbol:"AAA", provider:"radar", closes:{"2026-12-04":12} };
  const next = { symbol:"AAA", provider:"other", closes:{"2026-12-04":13,"2026-12-07":14}, previousDates:{"2026-12-07":"2026-12-04"} };
  const merged = withFallback(first,next);
  assert.equal(merged.closes["2026-12-04"],12);
  assert.equal(merged.sources["2026-12-07"].provider,"other");
  assert.equal(reviewSecurity(merged,"2026-12-07",1,null).change,null);
});

test("ECB converts via EUR and rejects incomplete pairs", () => {
  const now = Date.parse("2026-12-08");
  const xml = "<Cube time='2026-12-07'><Cube currency='USD' rate='1.2'/><Cube currency='CNY' rate='8.4'/></Cube>";
  assert.ok(Math.abs(parseEcb(xml,now).rates["2026-12-07"] - 7) < 1e-9);
  assert.equal(parseEcb(xml.replace("USD","GBP"),now),null);
});
