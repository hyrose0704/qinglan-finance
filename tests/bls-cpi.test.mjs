import { test } from "node:test";
import assert from "node:assert/strict";
import { cpiArchiveLinks, parseBlsCpiRelease } from "../lib/bls-cpi.ts";
import { buildMorningEdition, mergeBriefArchives, readBriefArchive, supplementOfficialCpi } from "../lib/morning-brief.ts";

const url = "https://www.bls.gov/news.release/archives/cpi_12102026.htm";
const oldUrl = "https://www.bls.gov/news.release/archives/cpi_11102026.htm";
const now = Date.parse("2026-12-11T05:30:00Z");
const html = `<title> Consumer Price Index News Release - 2026 M11 Results </title>
<PRE>Transmission of material in this release is embargoed until
8:30 a.m. (ET) Thursday, December 10, 2026          USDL-26-1764</PRE>`;
const item = { title: "Consumer Price Index News Release - 2026 M11 Results", url, publishedAt: "2026-12-10T13:30:00.000Z" };
const source = { id: "cpi", status: "fetched", checkedAt: new Date(now).toISOString(), item };

test("extract canonical CPI links from Atom even when the RSS endpoint date is early", () => {
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry><link href="${oldUrl}" /></entry>
    <entry><link href="${url}" /><published>2026-12-10T08:00:44-05:00</published></entry>
    <entry><link href="https://www.bls.gov.evil.example/news.release/archives/cpi_12102026.htm"/></entry>
    <entry><link href="${url}"/></entry></feed>`;
  assert.deepEqual(cpiArchiveLinks(atom), [url, oldUrl]);
  assert.deepEqual(cpiArchiveLinks(`<rss><channel><item><link>${url}</link></item></channel></rss>`), [url]);
  assert.deepEqual(cpiArchiveLinks("<!DOCTYPE feed>" + atom), []);
  assert.deepEqual(parseBlsCpiRelease(html, url, now), item);
  assert.deepEqual(parseBlsCpiRelease(html, null, now), item);
  assert.equal(parseBlsCpiRelease(html, url, Date.parse("2026-12-10T13:29:59Z")), null);
  assert.equal(parseBlsCpiRelease(html, oldUrl, now), null);
  assert.equal(parseBlsCpiRelease("<html>Service error</html>", url, now), null);
  const summer = html.replace("Thursday, December 10", "Wednesday, August 12");
  assert.equal(parseBlsCpiRelease(summer, url.replace("1210", "0812"), now)?.publishedAt, "2026-08-12T12:30:00.000Z");
});

test("independent CPI supplement preserves six original links and cutoff across retries and archive merges", () => {
  const news = Array.from({ length: 6 }, (_, i) => ({
    sourceId: "cnbc", title: "Gold " + i, url: "https://www.cnbc.com/" + i, publishedAt: "2026-12-10T15:00:00Z",
    period: "previous-day", topics: ["gold"], note: "Synthetic headline",
  }));
  const args = { now: now - 1800000, domestic: null, spot: [], nasdaq: [], dxy: [], news,
    sources: [{ id: "cpi", status: "unavailable", checkedAt: null, count: 0 }] };
  const edition = buildMorningEdition(args);
  const base = { version: 1, editions: [edition] };
  const filled = supplementOfficialCpi(base, source, now);
  const row = filled.editions[0];
  assert.deepEqual(row.news, edition.news);
  assert.equal(row.cutoff, "2026-12-11T09:00:00+08:00");
  assert.equal(row.generatedAt, edition.generatedAt);
  assert.deepEqual(row.officialCpi, item);
  assert.equal(row.sources.find(x => x.id === "cpi").count, 1);
  assert.ok(!row.gaps.some(g => g.includes("CPI未成功采集")));
  assert.deepEqual(readBriefArchive(filled, now), filled);
  assert.deepEqual(supplementOfficialCpi(filled, { ...source, status: "cached" }, now + 60000), filled);
  assert.deepEqual(mergeBriefArchives([filled, { ...base, editions: [{ ...edition, updatedAt: new Date(now + 1000).toISOString() }] }]).editions[0].officialCpi, item);
  const later = { ...item, publishedAt: "2026-12-11T01:00:01.000Z" };
  assert.equal(supplementOfficialCpi(base, { ...source, item: later }, now).editions[0].officialCpi, undefined);
  assert.equal(readBriefArchive({ ...base, editions: [{ ...edition, officialCpi: later }] }, now).editions.length, 0);
  assert.deepEqual(supplementOfficialCpi(base, { ...source, item: null, status: "unavailable" }, now), base);
});
