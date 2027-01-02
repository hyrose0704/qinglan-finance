import { test } from "node:test";
import assert from "node:assert/strict";
import { briefInsights } from "../lib/brief-insights.ts";
import { LESSONS } from "../lib/curriculum.ts";
import { EMPTY_PROFILE } from "../lib/finance.ts";
import { returnContributions } from "../lib/portfolio.ts";

const prior = "2026-12-04", day = "2026-12-07";
const fx = { rates: { [prior]: 7, [day]: 6.95, "2026-12-08": 9 } };
function move(id, unit, previousValue, value) {
  return { id, name: id, unit, date: day, previousDate: prior, previousValue, value, url: "https://example.org/" + id };
}
const edition = {
  reviewDate: day, movements: [
    move("domestic", "元/克", 710, 706),
    move("gold", "美元/盎司", 100 * 31.1034768, 101 * 31.1034768),
    move("nasdaq", "点", 100, 110),
    move("fund", "元/份", 2, 2.16),
  ],
};
const profile = {
  ...EMPTY_PROFILE, goldGrams: 20, fundUnits: 1000, maxLoss: 800,
  filledFields: ["goldGrams", "fundUnits", "maxLoss"],
  positions: [
    { symbol: "fund019442", units: 0, name: "已单列基金" },
    { symbol: "NVDA", units: 0, name: "仅关注" },
  ],
};
const empty = new Map();
const publicCards = cards => cards.filter(card => !card.private);
const contributions = cards => cards.filter(card => card.lessonId === "return-contribution");

test("the lesson and brief use opening weights, including offsetting gains and losses", () => {
  const rows = [{ name: "股票", opening: 8000, amount: 160 }, { name: "基金", opening: 2000, amount: -100 }];
  const result = returnContributions(rows);
  assert.equal(result.amount, 60);
  assert.equal(result.change, 0.006);
  assert.deepEqual(result.items.map(row => [row.weight, row.change, row.contribution]), [[0.8, 0.02, 0.016], [0.2, -0.05, -0.01]]);
  const flat = returnContributions([rows[0], { ...rows[1], amount: -160 }]);
  assert.equal(flat.change, 0);
  assert.deepEqual(flat.items.map(row => row.contribution), [0.016, -0.016]);
  assert.equal(returnContributions([rows[0]]), null);
  for (const invalid of [{ opening: 0 }, { opening: NaN }, { amount: null }, { amount: -2001 }]) {
    assert.equal(returnContributions([rows[0], { ...rows[1], ...invalid }]), null);
  }
});

function navEdition(date, reviewDate, previousDate, previousValue, value, collectedAt = date + "T08:45:00+08:00") {
  return { date, reviewDate, cutoff: date + "T09:00:00+08:00", movements: [
    { ...move("fund", "元/份", previousValue, value), date: reviewDate, previousDate, collectedAt, source: "单位净值" },
  ] };
}

const navDays = [
  navEdition("2026-12-05", "2026-12-04", "2026-12-03", 1, 1.2),
  navEdition("2026-12-08", "2026-12-07", "2026-12-04", 1.2, 0.9),
  navEdition("2026-12-09", "2026-12-08", "2026-12-07", 0.9, 1.08),
  navEdition("2026-12-10", "2026-12-09", "2026-12-08", 1.08, 0.2),
];
function navCard(editions, profile = EMPTY_PROFILE) {
  return briefInsights(profile, editions[2], empty, empty, null, editions).find(card => card.lessonId === "peak-drawdown");
}

test("fund drawdown links only known NAVs, separates the trough and latest, and scales only explicitly saved units", () => {
  const card = navCard(navDays);
  assert.equal(card.private, false);
  assert.match(card.observation, /12-03 至 2026-12-08.*4 个净值日.*25\.00%/);
  assert.match(card.reason, /12-04.*1\.2000.*12-07.*0\.9000.*33\.33%.*10\.00%/);
  assert.equal(card.sources.length, 1);
  assert.doesNotMatch(card.reason, /持有/);
  const personal = navCard(navDays, profile);
  assert.equal(personal.private, true);
  assert.match(personal.reason, /当前填写的 1000 份.*300\.00 元.*交易流水/);
  assert.equal(navCard(navDays, { ...profile, filledFields: [] }).private, false);
  assert.match(navCard(navDays, { ...profile, mode: "demo" }).reason, /演示档案/);
});

test("fund drawdown respects the issue cutoff, conflicts and adjustments", () => {
  const [first, second, third, future] = navDays;
  const revised = (issue, fields) => ({ ...issue, movements: [{ ...issue.movements[0], ...fields }] });
  const late = revised(third, { collectedAt: third.date + "T09:00:01+08:00" });
  assert.match(navCard([first, second, late, future]).observation, /至 2026-12-07.*3 个净值日.*止于 2026-12-07/);
  assert.match(navCard([first, second, revised(third, { collectedAt: undefined }), future]).observation, /止于 2026-12-07/);
  for (const fields of [{ previousValue: 0.92 }, { comparisonNote: "待核对分红" }, { previousDate: undefined }]) {
    const card = navCard([first, second, revised(third, fields), future], profile);
    assert.match(card.observation, /暂缓计算/);
    assert.equal(card.private, false);
  }
});

test("gold and fund currency bridges reconcile to dated changes, with private amounts isolated", () => {
  const cards = briefInsights(profile, edition, empty, empty, fx);
  const market = briefInsights(EMPTY_PROFILE, edition, empty, empty, fx);
  assert.deepEqual(publicCards(cards), market);
  assert.deepEqual(market.map(item => item.asset), ["gold", "nasdaq"]);
  assert.match(market[0].reason, /\+7.00.*−5.05.*−5.95/);
  assert.match(market[1].reason, /−0.79.*\+9.21%.*\+8.00%.*−1.21/);
  assert.equal(cards.length, 6);
  const [group] = contributions(cards);
  assert.ok(group.private);
  assert.match(group.title, /2026-12-04 至 2026-12-07/);
  assert.match(group.observation, /2 项期初共 16,200.00 元，合计变动 \+80.00 元（\+0.49%）/);
  assert.match(group.reason, /019442.*\+0.99 个百分点.*Au99.99.*−0.49 个百分点/);
  assert.doesNotMatch(group.reason, /仅关注|已单列基金/);
  const [risk, gold, fund] = cards;
  assert.match(gold.observation, /−80.00 元/);
  assert.match(gold.reason, /\+140.00.*−101.00.*−119.00/);
  assert.match(fund.observation, /\+160.00 元/);
  assert.match(fund.reason, /\+200.00.*−15.71.*−24.29/);
  assert.match(risk.observation, /2 项合计 16,280.00.*86.73%.*019442/);
  assert.match(risk.reason, /5%.*814.00.*超出 14.00/);
  assert.ok(cards.every(card => LESSONS.some(lesson => lesson.id === card.lessonId)));
  assert.ok(market.every(card => card.sources.some(link => link.url.includes("ecb.europa.eu"))));
});

test("misaligned dates, futures basis, missing NAV and missing FX never produce spurious attribution", () => {
  const changed = { ...edition, movements: edition.movements.map(move => {
    if (move.id === "domestic") return { ...move, previousDate: "2026-12-03" };
    if (move.id === "fund") return { ...move, date: "2026-12-08" };
    return move;
  }) };
  const [risk, gold, fund] = briefInsights(profile, changed, empty, empty, fx);
  assert.match(risk.observation, /另有 1 项缺价格或汇率/);
  assert.match(gold.reason, /窗口不同/);
  assert.match(fund.reason, /仍待可比净值/);
  const futures = { ...edition, movements: edition.movements.map(move =>
    move.id === "gold" ? { ...move, name: "COMEX黄金连续期货" } : move) };
  assert.match(briefInsights(EMPTY_PROFILE, futures, empty, empty, fx)[0].reason, /期货基差/);
  const partial = briefInsights(profile, edition, empty, empty, { rates: { [day]: 6.95 } });
  assert.equal(partial.length, 4);
  assert.equal(contributions(partial).length, 1); // Both holdings are already priced in CNY.
  assert.ok(publicCards(partial).every(card => card.reason.includes("参考汇率")));
  assert.equal(briefInsights(profile, { reviewDate: day, movements: [] }, empty, empty, null).length, 2);
});

test("contribution requires a common start date and comparable data, even when two prices exist", () => {
  for (const patch of [{ previousDate: "2026-12-03" }, { comparisonNote: "单位净值跨分红，缺少可比基准。" }]) {
    const issue = { ...edition, movements: edition.movements.map(m => m.id === "fund" ? { ...m, ...patch } : m) };
    const cards = briefInsights(profile, issue, empty, empty, fx);
    assert.equal(contributions(cards).length, 0);
    assert.match(cards[0].observation, /暂缓比较涨跌贡献/);
    if (patch.previousDate) assert.doesNotMatch(cards[0].observation, /绝对金额最大/);
  }
});

test("the property ETF compares aligned closes only and never exposes the household's amounts", () => {
  const sector = { symbol: "sh512200", currency: "CNY", name: "房地产", kind: "etf", url: "https://gu.qq.com/sh512200",
    closes: { [prior]: 1, [day]: 1.02, "2026-12-08": 2 }, previousDates: { [day]: prior } };
  const index = { ...sector, symbol: "sh000300", kind: "index", name: "沪深300", url: "https://gu.qq.com/sh000300",
    closes: { [prior]: 4000, [day]: 3980, "2026-12-03": 3800 } };
  const stock = { ...sector, symbol: "sh600048", kind: "stock", name: "虚构的房企持仓", peer: sector.symbol,
    closes: { [prior]: 10, [day]: 10.3 } };
  const items = new Map([sector, index, stock].map(item => [item.symbol, item]));
  const held = { ...EMPTY_PROFILE, positions: [{ ...stock, units: 100 }] };
  const visible = briefInsights(held, edition, items, items, null);
  const view = () => briefInsights(EMPTY_PROFILE, edition, empty, items, null).find(c => c.lessonId === "housing-price-index");
  const card = view();
  assert.deepEqual(publicCards(visible), briefInsights(EMPTY_PROFILE, edition, empty, items, null));
  assert.match(card.observation, /2026-12-04 至 2026-12-07.*\+2.00%.*−0.50%.*\+2.50 个百分点/);
  assert.equal(card.practiceLessonId, "housing-yield");
  assert.ok(card.sources.some(link => link.url === index.url));
  const personal = visible.find(c => c.symbol === stock.symbol);
  assert.match(personal.reason, /房地产 ETF（512200）.*\+20.00 元.*\+10.00 元/);
  assert.match(personal.observation, /\+30.00 元/);
  assert.doesNotMatch(JSON.stringify(card), /虚构的房企持仓|30.00 元/);
  items.set(index.symbol, { ...index, previousDates: { [day]: "2026-12-03" } });
  assert.match(view().observation, /暂不计算差距/);
  assert.doesNotMatch(view().observation, /百分点/);
  items.set(sector.symbol, { ...sector, closes: { [prior]: 1, "2026-12-08": 2 } });
  assert.match(view().observation, /缺少房地产 ETF/);
  assert.doesNotMatch(view().observation, /%/);
});

test("custom stocks use a dated A-share comparison and show a reversal after USD conversion", () => {
  const stock = { symbol: "sh600000", name: "甲", kind: "stock", currency: "CNY", units: 10 };
  const usd = { symbol: "XYZ", name: "乙", kind: "stock", currency: "USD", units: 10 };
  const index = { symbol: "sh000300", name: "沪深300", kind: "index", currency: "CNY" };
  function quote(item, close) {
    return [item.symbol, { ...item, url: "https://example.org/" + item.symbol,
      closes: { [prior]: 100, [day]: close, "2026-12-08": 200 }, previousDates: { [day]: prior } }];
  }
  const items = new Map([quote(stock, 105), quote(usd, 100.5), quote(index, 101)]);
  const personal = { ...EMPTY_PROFILE, positions: [usd, stock] };
  const cards = briefInsights(personal, edition, items, items, fx);
  assert.match(cards[0].observation, /8,034.75/);
  assert.doesNotMatch(cards[0].reason, /可承受亏损/);
  assert.match(cards[1].reason, /沪深300.*\+10.00 元.*\+40.00 元/);
  assert.match(cards[2].observation, /−15.25 元/);
  assert.match(cards[2].reason, /\+35.00 元.*−50.25 元.*反转/);
  const [group] = contributions(cards);
  assert.match(group.observation, /8,000.00 元，合计变动 \+34.75 元（\+0.43%）/);
  assert.match(group.reason, /甲.*\+0.63 个百分点.*乙.*−0.19 个百分点/);
  const missing = briefInsights(personal, edition, items, items, null);
  assert.equal(contributions(missing).length, 0);
  const mixed = { ...profile, positions: personal.positions };
  const incomplete = contributions(briefInsights(mixed, edition, items, items, null));
  assert.match(incomplete[0].observation, /3 项期初共 17,200.00.*另有 1 项/);
  const earlier = { ...edition, movements: edition.movements.map(m => ({ ...m, previousDate: "2026-12-03" })) };
  const separate = contributions(briefInsights(mixed, earlier, items, items, fx));
  assert.equal(separate.length, 2);
  assert.match(separate[0].observation, /16,200.00.*另有 2 项/);
  assert.match(separate[1].observation, /8,000.00.*另有 2 项/);
  assert.match(contributions(briefInsights(mixed, edition, items, items, fx))[0].reason, /其余 1 项合计贡献/);
  assert.match(missing[0].observation, /另有 1 项缺价格或汇率/);
  assert.match(missing[2].observation, /人民币金额待补/);
  assert.deepEqual(publicCards(cards), briefInsights(EMPTY_PROFILE, edition, empty, empty, fx));
});
