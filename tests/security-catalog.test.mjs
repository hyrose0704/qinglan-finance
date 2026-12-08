import test from "node:test";
import assert from "node:assert/strict";
import {
  applySinaCloses, catalogItem, encodeCatalog, mergeCatalogItem, parseCatalogHistory,
  parseFundTable, parseUsDirectory, readCatalog,
} from "../lib/security-catalog.ts";

const now = Date.parse("2026-12-08T15:30:00+08:00");
const checkedAt = new Date(now).toISOString();
const today = "2026-12-08", yesterday = "2026-12-07", friday = "2026-12-04";

test("catalog distinguishes exchange trading and fund NAV, rejects unknown symbols, unsafe dates and undated fund comparisons", () => {
  const rows = [
    ["sz000001", "平安银行", "stock", [[today, 11, 10], ["2026-11-31", 99], ["2026-12-09", 99]]],
    ["fund000001", "华夏成长", "fund", [[yesterday, 1.2, 1.1]]],
    ["fund000001", "重复", "fund", []],
    ["../secret", "路径", "stock", []],
    ["AAPL", "Apple", "stock", [[today, 300], [yesterday, 200]]],
  ];
  const items = readCatalog({ checkedAt, rows }, now);
  assert.equal(items.length, 3);
  assert.deepEqual(items[0].closes, { [today]: 11 });
  assert.equal(items[0].reference[today], 10);
  assert.deepEqual(items[1].reference, {});
  assert.deepEqual(items[2].closes, { [yesterday]: 200 });
  assert.equal(items[2].currency, "USD");
  assert.deepEqual(readCatalog({ checkedAt, rows: encodeCatalog(items) }, now), items);
  assert.equal(readCatalog({ checkedAt, rows }, now - 86400000), null);
});

test("fund table retains delayed NAV by disclosure date and requires agreement with published return", () => {
  const rows = [
    ["019442","纳指人民币", "", "", "", "1.21", "", "", ""],
    ["000001","偏股", "", "1.25", "", "1.00", "", "", "25.00"],
    ["000002","分红", "", "1.25", "", "1.00", "", "", "30.00"],
    ["000003","美元现汇", "", "1", "", "1", "", "", "0.00"],
  ];
  const table = 'var db={datas:' + JSON.stringify(rows) + ',count:[],showday:["2026-12-07","2026-12-04"]}';
  const [late, normal, ex, extra] = parseFundTable(table, now);
  assert.equal(extra, undefined);
  assert.deepEqual(late.closes, { [friday]: 1.21 });
  assert.equal(normal.previousDates[yesterday], friday);
  assert.deepEqual(ex.previousDates, {});
  assert.deepEqual(parseFundTable(table.replace("datas:[", "datas:[alert(1),"), now), []);
  const corrected = parseCatalogHistory(normal, { ErrorCode: "0", Datas: [
    { FSRQ: yesterday, DWJZ: "1.25", JZZZL: "30", NAVTYPE: "1" },
    { FSRQ: friday, DWJZ: "1", JZZZL: "1", NAVTYPE: "1" },
  ] }, now);
  assert.deepEqual(corrected.previousDates, {});
  assert.equal(normal.previousDates[yesterday], friday);
});

test("Nasdaq directory excludes test symbols, unsupported punctuation and warrants", () => {
  const items = parseUsDirectory([
    "Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot Size|Test Issue|",
    "Y|AAPL|Apple|Q|Q|N|100|N|", "Y|QQQ|Nasdaq ETF|Q|G|Y|100|N|",
    "Y|TEST|Test|Q|G|N|100|Y|", "Y|BRK.B|Berkshire|N||N|100|N|", "Y|ABCW|ABC warrants|Q|G|N|100|N|",
  ].join("\n"));
  assert.deepEqual(items.map(item => [item.symbol, item.kind]), [["AAPL", "stock"], ["QQQ", "etf"]]);
});

test("Sina snapshots require a dated completed session and never invent the preceding session", () => {
  const item = catalogItem("sh600519", "贵州茅台", "stock");
  const items = new Map([[item.symbol, item]]);
  const fields = Object.assign(Array(32).fill(""), { 2: "100", 3: "105", 8: "125", 30: today, 31: "15:00:01" });
  const feed = 'var hq_str_sh600519="' + fields.join(",") + '";';
  applySinaCloses(feed, items, now - 1800000);
  applySinaCloses(feed.replace("15:00:01", "14:59:59"), items, now);
  assert.deepEqual(item.closes, {});
  applySinaCloses(feed, items, now);
  assert.deepEqual(item.closes, { [today]: 105 });
  assert.deepEqual(item.reference, { [today]: 100 });
  assert.deepEqual(item.previousDates, {});
});

test("Tencent unadjusted sessions require matching market, symbol and completed date, and cannot bridge invalid rows", () => {
  const item = catalogItem("sz000001", "平安银行", "stock");
  const qt = Object.assign(Array(31).fill(""), { 0: "51", 2: "000001", 3: "11", 4: "10", 30: "20261208150001" });
  const day = [[friday, "", "9", "", "", "1"], [yesterday, "", "10", "", "", "1"], [today, "", "11", "", "", "1"]];
  const data = { code: 0, data: { sz000001: { day, qt: { sz000001: qt } } } };
  assert.deepEqual(parseCatalogHistory(item, data, now).previousDates, { [yesterday]: friday, [today]: yesterday });
  qt[4] = "9.99";
  const ex = parseCatalogHistory(item, data, now);
  assert.equal(ex.previousDates[today], undefined);
  assert.equal(ex.reference[today], 9.99);
  day[1][2] = null;
  assert.deepEqual(parseCatalogHistory(item, data, now).previousDates, {});
  qt[0] = "1";
  assert.equal(parseCatalogHistory(item, data, now), item);
});

test("rolling snapshots retain 28 dated observations and drop invalid comparisons after a revision", () => {
  const old = catalogItem("fund000001", "华夏成长", "fund");
  for (let i = 1; i <= 29; i++) {
    const day = "2026-11-" + String(i).padStart(2, "0");
    old.closes[day] = i;
    old.previousDates[day] = "2026-11-" + String(i - 1).padStart(2, "0");
  }
  const [item] = readCatalog({ checkedAt, rows: encodeCatalog([old]) }, now);
  assert.equal(Object.keys(item.closes).length, 28);
  assert.equal(item.previousDates["2026-11-02"], undefined);
  const revised = mergeCatalogItem(item, { ...item, closes: { "2026-11-20": 19.5 }, previousDates: {} });
  assert.equal(revised.previousDates["2026-11-21"], undefined);
});

test("US exchange-qualified history restores the actual prior date without admitting an obsolete generic row", () => {
  const apple = catalogItem("AAPL", "Apple", "stock");
  const quote = Object.assign(Array(31).fill(""), {
    2: "AAPL.OQ", 3: "349.46", 4: "345.87", 30: "2026-12-07 16:00:01",
  });
  const last = [yesterday, "", "349.46", "", "", "30017582"];
  const payload = (symbol, prior) => ({ code: 0, data: {
    [symbol]: { day: [prior, last], qt: { [symbol]: quote } },
  } });
  const generic = parseCatalogHistory(apple, payload("usAAPL", ["2011-06-02", "", "346.22", "", "", "10"]), now);
  assert.deepEqual(generic.closes, { [yesterday]: 349.46 });
  assert.equal(generic.reference[yesterday], 345.87);
  const qualified = parseCatalogHistory(generic, payload("usAAPL.OQ", [friday, "", "345.87", "", "", "10"]), now);
  assert.equal(qualified.previousDates[yesterday], friday);
  assert.deepEqual(qualified.reference, {});
});

test("the snapshot confirms an exchange reference only against a matching observed prior weekday", () => {
  const item = catalogItem("sh600519", "贵州茅台", "stock");
  item.closes = { [friday]: 100, [yesterday]: 101, [today]: 102 };
  item.reference = { [yesterday]: 100, [today]: 100.5 };
  const [restored] = readCatalog({ checkedAt, rows: encodeCatalog([item]) }, now);
  assert.deepEqual(restored.previousDates, { [yesterday]: friday });
  assert.deepEqual(restored.reference, { [today]: 100.5 });
});
