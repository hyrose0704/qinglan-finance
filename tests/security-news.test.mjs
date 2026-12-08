import test from "node:test";
import assert from "node:assert/strict";
import { buildSecurityNews, parseNotices, parseOfficialPage, parseSinaNews, readSecurityNews, securityInsights } from "../lib/security-news.ts";

const now = Date.parse("2026-12-08T10:00:00+08:00");
const edition = { reviewDate: "2026-12-07", cutoff: "2026-12-08T09:00:00+08:00", news: [] };
const cn = { symbol: "sz000001", name: "平安银行", currency: "CNY", kind: "stock" };
const us = { symbol: "NVDA", name: "英伟达", currency: "USD", kind: "stock" };
const headline = (title, publishedAt, key) => ({ title, publishedAt, provider: "sina", url: "https://finance.sina.com.cn/" + key });
const snapshot = events => buildSecurityNews(events, now, []);
const evidence = (item, events, issue = edition) => securityInsights(item, issue, snapshot(events)).evidence;

test("the issue cutoff is inclusive, post-close stories are follow-ups and prior sessions stay separate", () => {
  const rows = evidence(cn, [
    headline("平安银行业绩", "2026-12-06T23:59:59+08:00", "early"),
    headline("平安银行贷款", "2026-12-07T14:59:59+08:00", "before"),
    headline("平安银行公告", "2026-12-07T15:00:00+08:00", "after"),
    headline("平安银行增持", edition.cutoff, "cutoff"),
    headline("平安银行减持", "2026-12-08T09:00:01+08:00", "late"),
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].timing, "境内常规收盘前");
  assert.ok(rows.slice(1).every(row => row.timing.includes("收盘后")));
  assert.match(rows.find(row => row.title.includes("增持")).analysis, /流通股/);
});

test("an afternoon refresh preserves the original morning headline even when the later sample is full", () => {
  const early = headline("平安银行贷款", edition.cutoff, "original");
  const later = Array.from({ length: 170 }, (_, i) => headline("业绩" + i, "2026-12-08T09:01:00+08:00", i));
  const rows = evidence(cn, [early, ...later, { ...early, title: "平安银行盘中更新" }]);
  assert.deepEqual(rows.map(row => row.title), [early.title]);
});

test("US daylight saving, early-close uncertainty and fund valuation dates have distinct labels", () => {
  const winter = headline("Nvidia earnings", "2026-12-07T21:00:00Z", "winter");
  assert.match(evidence(us, [winter])[0].timing, /收盘后/);
  assert.match(evidence(us, [{ ...winter, publishedAt: "2026-12-07T18:30:00Z" }])[0].timing, /提前收盘/);
  const july = { reviewDate: "2026-07-06", cutoff: "2026-07-07T09:00:00+08:00", news: [] };
  const summer = { ...winter, publishedAt: "2026-07-06T20:00:00Z" };
  const archive = buildSecurityNews([summer], Date.parse(july.cutoff), []);
  assert.match(securityInsights(us, july, archive).evidence[0].timing, /收盘后/);
  const fund = { name: "万家纳指100", symbol: "fund019442", currency: "CNY", kind: "fund" };
  assert.match(evidence(fund, [headline("纳指下跌", winter.publishedAt, "fund")])[0].timing, /估值/);
});

test("notices use the public display timestamp and exchange-qualified codes, never a nominal date", () => {
  const row = { title: "平安银行公告", art_code: "AN123456", display_time: "2026-12-07 19:01:02:100",
    notice_date: "2026-12-08 00:00:00", codes: [{ stock_code: "000001", market_code: "0" }] };
  const events = parseNotices({ data: { list: [row, { ...row, display_time: "" }] } }, "notice");
  assert.equal(events.length, 1);
  assert.equal(events[0].publishedAt, "2026-12-07T11:01:02.100Z");
  assert.equal(evidence(cn, events)[0].scope, "直接公告");
  for (const symbol of ["sh000001", "fund000001"]) assert.deepEqual(evidence({ ...cn, symbol }, events), []);
  const etf = parseNotices({ data: { list: [{ ...row, title: "溢价风险提示",
    codes: [{ stock_code: "513100", market_code: "1" }, { stock_code: "513100", market_code: "150" }] }] } }, "fund");
  assert.deepEqual(etf[0].symbols, ["sh513100", "fund513100"]);
  assert.match(evidence({ ...cn, symbol: "sh513100" }, etf)[0].analysis, /折|溢价/);
});

test("policy matching separates official text, reporting, unrelated central banks and unverified URLs", () => {
  const stamp = "2026-12-07T10:00:00+08:00";
  const pboc = parseOfficialPage("pboc", "https://www.pbc.gov.cn/news",
    "<title>中国人民银行公开市场操作</title>文章来源：人民银行<td><!--日期-->2026-12-07 10:00:00</td>");
  assert.equal(pboc.length, 1);
  assert.deepEqual(parseOfficialPage("gov", "https://www.gov.cn/news", '<title>政策</title><meta name="createDate" content="2026-12-07">'), []);
  const events = [...pboc, headline("中国央行降准", stamp, "cn"), headline("欧洲央行计划加息", stamp, "eu"),
    { ...headline("平安银行公告", stamp, "bad"), url: "https://finance.sina.com.cn@invalid.example/story" }];
  const rows = evidence(cn, events);
  assert.deepEqual(rows.map(row => row.scope), ["政策与数据原文", "政策报道"]);
  assert.match(rows[0].analysis, /净投放/);
  assert.equal(evidence(us, events).length, 0);
  assert.equal(securityInsights(cn, edition, null).evidence.length, 0);
});

test("rolling cache removes expired dates and duplicates, rejecting missing timestamps and future snapshots", () => {
  const raw = { title: "Nvidia earnings", url: "https://finance.sina.com.cn/us", ctime: String(Date.parse("2026-12-07T14:00:00Z") / 1000) };
  const rows = parseSinaNews({ result: { data: [raw, { ...raw, ctime: "" }] } });
  assert.equal(rows.length, 1);
  const archive = snapshot([...rows, ...rows, headline("旧消息", "2026-11-30T23:59:59+08:00", "old")]);
  assert.equal(readSecurityNews(archive, now).events.length, 1);
  assert.equal(readSecurityNews(archive, now - 120000), null);
  const issue = { ...edition, news: [{ title: "Nvidia outlook", sourceId: "cnbc", url: "https://www.cnbc.com/news", publishedAt: rows[0].publishedAt }] };
  assert.equal(securityInsights(us, issue, null).evidence[0].source, "CNBC");
});
