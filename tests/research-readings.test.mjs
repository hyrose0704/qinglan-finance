import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { LESSONS } from "../lib/curriculum.ts";
import { readReadings, readingSources, readingsAt } from "../lib/research-readings.ts";
import { dueSources, parseReadings, refreshReadings } from "../scripts/update-readings.mjs";

const [pbc, stats, bis, fed, ecb] = readingSources;
const now = Date.parse("2026-12-09T00:45:00Z");
const paper = (title, url, date = "Tue, 8 Dec 2026 18:30:00 +0100") =>
  "<item><title>" + title + "</title><link><![CDATA[" + url + "]]></link><pubDate>" + date + "</pubDate></item>";
const url = "https://www.federalreserve.gov/econres/notes/feds-notes/gold.html";
const [gold] = parseReadings(fed, paper("Gold &amp; FX", url), now);

test("official publication search checks the source, topic, time zone and calendar date", () => {
  assert.equal(gold.title, "Gold & FX");
  assert.equal(gold.lessonId, "gold-premium");
  assert.equal(gold.publishedAt, "2026-12-08T17:30:00.000Z");
  const rejects = [
    paper("Inflation", url.replace(".gov/", ".gov.example.org/")),
    paper("Inflation", url.replace("https:", "http:")),
    paper("Mapping discourse", url),
    paper("Credit risk", url, "2026-12-10T00:00:00Z"),
    paper("Credit risk", url, "2026-11-31T00:00:00Z"),
    paper("Credit risk", url, "2026-12-01"),
  ];
  assert.deepEqual(parseReadings(fed, rejects.join(""), now), []);
  const rdf = '<item rdf:about="paper"><title>Monetary policy</title><link>https://www.bis.org/publications/paper-1</link>' +
    "<dc:date>2026-12-07T00:00:00Z</dc:date></item>";
  assert.equal(parseReadings(bis, rdf, now)[0].lessonId, "policy-surprise");
  const pdf = paper("Inflation", "https://www.ecb.europa.eu//pub/pdf/test.pdf");
  assert.equal(parseReadings(ecb, pdf, now)[0].url, "https://www.ecb.europa.eu/pub/pdf/test.pdf");
});

test("the NBS residential price title reaches housing lessons without backdating the discovery", () => {
  const row = title => '<a href="./202612/t20261207_1966000.html" title="' + title + '">解读</a><span>2026-12-07</span>';
  const items = parseReadings(stats, row("解读11月份商品住宅销售价格变动情况统计数据"), now);
  assert.equal(items[0].lessonId, "housing-price-index");
  assert.equal(readingsAt({ items }, "2026-12-08T09:00:00+08:00").length, 0);
  assert.equal(readingsAt({ items }, "2026-12-09T09:00:00+08:00").length, 1);
  assert.equal(parseReadings(stats, row("房地产开发投资数据解读"), now)[0].lessonId, "revenue-drivers");
});

test("Chinese indexes use Beijing day end, resolve official paths and collapse duplicate mobile links", () => {
  const report = '<a href="/zhengcehuobisi/125207/125227/125957/2026/1/index.html" title="中国货币政策执行报告">报告</a>' +
    '<span class="hui12">2026-12-08</span>';
  assert.equal(parseReadings(pbc, report, now)[0].publishedAt, "2026-12-08T15:59:59.999Z");
  assert.deepEqual(parseReadings(pbc, report.replace("12-08", "12-09"), now), []);
  const row = '<a href="./202612/t20261208_123.html" target="_blank" title="工业企业利润">解读</a>\n<span>2026-12-08</span>';
  const items = parseReadings(stats, row + row, now);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://www.stats.gov.cn/sj/sjjd/202612/t20261208_123.html");
});

test("morning reading eligibility respects first observation even for an older publication", () => {
  const initial = refreshReadings(null, new Map([[fed.source, [gold]]]), now);
  assert.deepEqual(readingsAt(initial, "2026-12-09T08:44:59+08:00"), []);
  assert.deepEqual(readingsAt(initial, "2026-12-09T09:00:00+08:00"), [gold]);
  const repeat = { ...gold, firstSeenAt: new Date(now + 1000).toISOString() };
  const updated = refreshReadings(initial, new Map([[fed.source, [repeat]]]), now + 1000);
  assert.equal(updated.items[0].firstSeenAt, gold.firstSeenAt);
  const invalid = { ...initial, items: [{ ...gold, url: "javascript:alert(1)" }] };
  assert.equal(readReadings(invalid, now), null);
  assert.equal(readReadings(initial, now - 1), null);
});

test("daily refresh rolls over at 06:00 Beijing, retries failed sources only, and preserves earlier entries", () => {
  const initial = refreshReadings(null, new Map([[fed.source, [gold]]]), now);
  assert.deepEqual(dueSources(initial, now + 1), []);
  const retry = dueSources(initial, now + 2 * 3600000);
  assert.equal(retry.length, readingSources.length - 1);
  assert.ok(!retry.includes(fed));
  assert.deepEqual(dueSources(initial, Date.parse("2026-12-10T05:59:59+08:00")), retry);
  const next = Date.parse("2026-12-10T06:00:00+08:00");
  assert.deepEqual(dueSources(initial, next), readingSources);
  const failed = refreshReadings(initial, new Map([[fed.source, []]]), next);
  assert.deepEqual(failed.items, [gold]);
  assert.deepEqual(failed.sources.find(row => row.source === fed.source), {
    source: fed.source, status: "unavailable", lastSuccessAt: initial.checkedAt,
  });
});

test("bundled readings have valid lesson destinations, bounded sources and unique original links", () => {
  const raw = JSON.parse(readFileSync(new URL("../public/readings.json", import.meta.url), "utf8"));
  const snapshot = readReadings(raw, Date.parse(raw.checkedAt));
  assert.deepEqual(snapshot, raw);
  assert.ok(snapshot.items.length > 0);
  const ids = new Set(LESSONS.map(lesson => lesson.id));
  for (const item of snapshot.items) assert.ok(ids.has(item.lessonId), item.lessonId);
  assert.equal(new Set(snapshot.items.map(item => item.url)).size, snapshot.items.length);
  for (const { source } of readingSources) {
    assert.ok(snapshot.items.filter(item => item.source === source).length <= 24);
  }
});
