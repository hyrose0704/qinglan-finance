import { readFileSync, writeFileSync } from "node:fs";
import { POLICY_SOURCES, parsePolicyFeed, readPolicySnapshot } from "../lib/policy.ts";

import { cpiArchiveLinks, parseBlsCpiRelease } from "../lib/bls-cpi.ts";

const now = Date.now();
let previous = null;
try { previous = readPolicySnapshot(JSON.parse(readFileSync("public/policy.json", "utf8")), now); } catch {}
try {
  const response = await fetch("https://hyrose0704.github.io/qinglan-finance/policy.json", { signal: AbortSignal.timeout(7000) });
  if (response.ok) {
    const published = readPolicySnapshot(await response.json(), now);
    if (published) previous = { generatedAt: published.generatedAt, sources: POLICY_SOURCES.map(spec => {
      const local = previous?.sources.find(source => source.id === spec.id);
      const remote = published.sources.find(source => source.id === spec.id);
      return Date.parse(remote?.checkedAt || "") > Date.parse(local?.checkedAt || "1970-01-01") ? remote : local || remote;
    }).filter(Boolean) };
  }
} catch {}

async function fetchText(url, accept, redirect = "error") {
  const response = await fetch(url, {
    headers: { "User-Agent": "QinglanFinance/1.0 (public RSS reader)", Accept: accept },
    redirect, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.text();
}
const xmlType = "application/rss+xml, application/xml, text/xml";

async function collectCpi(feedUrl) {
  try {
    const url = cpiArchiveLinks(await fetchText(feedUrl, xmlType))[0];
    if (!url) throw Error("no official archive link in feed");
    const item = parseBlsCpiRelease(await fetchText(url, "text/html"), url, now);
    if (item) return item;
    throw Error("archive missing a valid release time");
  } catch (error) {
    console.warn(`cpi feed/archive: ${error.message}; checking the official current release page.`);
  }
  const item = parseBlsCpiRelease(await fetchText("https://www.bls.gov/news.release/cpi.htm", "text/html"), null, now);
  if (!item) throw Error("current release page missing a valid release time");
  return item;
}

const results = await Promise.allSettled(POLICY_SOURCES.map(async spec => {
  const item = spec.id === "cpi" ? await collectCpi(spec.feedUrl)
    : parsePolicyFeed(await fetchText(spec.feedUrl, xmlType, "follow"), spec.host, now);
  if (!item) throw Error("No dated official release found");
  const old = previous?.sources.find(source => source.id === spec.id);
  if (spec.id === "cpi" && old?.item && Date.parse(old.item.publishedAt) > Date.parse(item.publishedAt)) {
    return { ...old, status: "cached" };
  }
  return { id: spec.id, status: "fetched", checkedAt: new Date(now).toISOString(), item };
}));
const sources = POLICY_SOURCES.map((spec, index) => {
  const result = results[index];
  if (result.status === "fulfilled") return result.value;
  const old = previous?.sources.find(source => source.id === spec.id);
  console.warn(`${spec.id}: collection unavailable (${result.reason?.message || "unknown error"}); retaining dated data if available.`);
  return { id: spec.id, status: old?.item ? "cached" : "unavailable", checkedAt: old?.checkedAt || null, item: old?.item || null };
});
writeFileSync("public/policy.json", JSON.stringify({ generatedAt: new Date(now).toISOString(), sources }));
console.log(`Official releases: ${sources.filter(source => source.status === "fetched").length} sources collected.`);
