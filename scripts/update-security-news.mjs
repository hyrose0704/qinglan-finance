import { readFileSync, writeFileSync } from "node:fs";
import { beijingDay } from "../lib/domestic-gold.ts";
import { morningWindow, parseMorningFeed } from "../lib/morning-brief.ts";
import { buildSecurityNews, parseNotices, parseOfficialPage, parseSinaNews, readSecurityNews } from "../lib/security-news.ts";

const file = "public/security-news.json";
const now = Date.now(), window = morningWindow(now);
const deadline = now + 50000;
const unavailable = new Set();
const events = [];

async function get(url, referer = new URL(url).origin + "/") {
  const response = await fetch(url, {
    headers: { Referer: referer, "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(Math.max(1, Math.min(8000, deadline - Date.now()))),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  return response.text();
}
let local, published;
try { local = readSecurityNews(JSON.parse(readFileSync(file, "utf8")), now); } catch {}
try { published = readSecurityNews(JSON.parse(await get("https://hyrose0704.github.io/qinglan-finance/security-news.json")), now); } catch {}
const previous = [local, published].filter(Boolean).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
const last = Date.parse(previous[0]?.checkedAt || "");
for (const snapshot of previous.reverse()) events.push(...snapshot.events);

async function source(label, task) {
  try { await task(); }
  catch (error) {
    unavailable.add(label);
    console.warn(label, error.message);
  }
}

async function news(lid, pages) {
  for (let page = 1; page <= pages; page++) {
    const url = "https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=" + lid + "&num=50&page=" + page;
    const rows = parseSinaNews(JSON.parse(await get(url, "https://finance.sina.com.cn/")));
    if (!rows.length) throw Error("Missing dated news");
    events.push(...rows);
    if (Date.parse(rows.at(-1).publishedAt) < window.start) break;
  }
}

async function notices(provider, date) {
  const params = new URLSearchParams({
    sr: "-1", page_size: "100", ann_type: provider === "notice" ? "A" : "fund",
    client_source: "web", f_node: "0", s_node: "0", begin_time: date, end_time: date,
  });
  for (let page = 1; page <= 4; page++) {
    params.set("page_index", String(page));
    const raw = await get("https://np-anotice-stock.eastmoney.com/api/security/ann?" + params, "https://data.eastmoney.com/notices/");
    const result = JSON.parse(raw);
    if (!Array.isArray(result?.data?.list)) throw Error("Missing notices");
    events.push(...parseNotices(result, provider));
    if (result.data.list.length < 100) break;
  }
}

async function official(provider, index, pattern) {
  const html = await get(index);
  const urls = [...new Set(Array.from(html.matchAll(pattern), match => new URL(match[1], index).href))].slice(0, 8);
  if (!urls.length) throw Error("Missing policy links");
  for (const url of urls) {
    const rows = parseOfficialPage(provider, url, await get(url));
    if (rows.length) events.push(...rows);
  }
}

if (!Number.isFinite(last) || now - last >= 3600000 || last < Date.parse(window.cutoff) || process.argv.includes("--force")) {
  await Promise.all([
    source("新浪财经", () => news(2509, 16)),
    source("新浪海外市场", () => news(2516, 13)),
    source("公司公告", async () => { for (const day of [window.reviewDate, window.date]) await notices("notice", day); }),
    source("基金公告", async () => { for (const day of [window.reviewDate, window.date]) await notices("fund", day); }),
    source("中国政府网", () => official("gov", "https://www.gov.cn/zhengce/", /href="(\.\/\d{6}\/content_\d+\.htm)"/g)),
    source("人民银行", () => official("pboc", "https://www.pbc.gov.cn/goutongjiaoliu/113456/113469/index.html", /href="(\/goutongjiaoliu\/113456\/113469\/\d+\/index\.html)"/g)),
    source("CNBC", async () => {
      const xml = await get("https://www.cnbc.com/id/10000664/device/rss/rss.html");
      if (!xml.includes("<rss")) throw Error("Missing feed");
      for (const row of parseMorningFeed(xml, "cnbc", now)) {
        events.push({ provider: "cnbc", title: row.title, url: row.url, publishedAt: row.publishedAt });
      }
    }),
  ]);
  const snapshot = buildSecurityNews(events, Date.now(), [...unavailable]);
  writeFileSync(file, JSON.stringify(snapshot));
  const current = snapshot.events.filter(event => Date.parse(event.publishedAt) >= window.start && Date.parse(event.publishedAt) <= Date.parse(window.cutoff));
  console.log("Public security news", window.date, current.length, "eligible events,", snapshot.events.length, "in rolling archive.");
} else {
  writeFileSync(file, JSON.stringify(previous.at(-1)));
  console.log("Retained recent security news snapshot", beijingDay(last));
}
