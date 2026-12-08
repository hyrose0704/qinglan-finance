import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { beijingDay } from "../lib/domestic-gold.ts";
import { applySinaCloses, catalogItem, encodeCatalog, loadCatalogHistory, mergeCatalogItem, parseFundTable, parseUsDirectory, readCatalog } from "../lib/security-catalog.ts";

const file = "public/catalog.json";
const now = Date.now(), force = process.argv.includes("--force");
const published = "https://hyrose0704.github.io/qinglan-finance/catalog.json";
const today = beijingDay(now);
const deadline = now + 180000;
const sina = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.";
async function get(url, encoding = "utf-8") {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Referer: url.includes("sina.com.cn") ? "https://finance.sina.com.cn/" : new URL(url).origin + "/" },
    signal: AbortSignal.timeout(url.includes("sina.com.cn") ? 6500 : 20000),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  return new TextDecoder(encoding).decode(await response.arrayBuffer());
}

const previous = [];
if (existsSync(file)) previous.push(JSON.parse(readFileSync(file, "utf8")));
try { previous.push(JSON.parse(await get(published))); }
catch { console.warn("No published catalog available. Checking the bundled copy."); }
const items = new Map();
let marketAt = 0, fundsAt = 0, delayedAt = 0;
for (const snapshot of previous.sort((a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt))) {
  const old = readCatalog(snapshot, now);
  if (!old) continue;
  for (const item of old) items.set(item.symbol, mergeCatalogItem(items.get(item.symbol), item));
  marketAt = Number(snapshot.marketAt) || 0;
  fundsAt = Number(snapshot.fundsAt) || 0;
  delayedAt = Number(snapshot.delayedAt) || 0;
}

async function batches(list, task, concurrency = 3) {
  const queue = list.map(value => ({ value, retry: true }));
  let successful = 0, lastError;
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const { value, retry } = queue.shift();
      try {
        await task(value);
        successful++;
      } catch (error) {
        lastError = error.cause?.message || error.message;
        if (/429/.test(lastError)) { queue.length = 0; return; }
        if (retry) queue.push({ value, retry: false });
      }
      await wait(300);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  if (successful < list.length) console.warn("Some catalog batches are missing", lastError || "deadline reached");
  return successful;
}

async function collectListed() {
  const pages = [];
  let expected = 0, countsReady = true;
  for (const node of ["hs_a", "etf_hq_fund"]) {
    try {
      const count = Number(JSON.parse(await get(sina + "getHQNodeStockCount?node=" + node)));
      if (!Number.isInteger(count) || count < 1 || count > 20000) throw Error("Unexpected security count " + node + " " + count);
      expected += count;
      for (let page = 1; page <= Math.ceil(count / 100); page++) pages.push({ node, page });
    } catch (error) {
      console.warn(error.message);
      countsReady = false;
    }
  }
  const listed = new Map();
  const complete = await batches(pages, async ({ node, page }) => {
    const url = sina + "getHQNodeData?page=" + page + "&num=100&sort=symbol&asc=1&node=" + node;
    const rows = JSON.parse(await get(url, "gb18030"));
    if (!Array.isArray(rows) || !rows.length) throw Error("Missing page");
    for (const row of rows) {
      if (row.symbol !== row.symbol?.slice(0, 2) + row.code || !/^(sh|sz|bj)\d{6}$/.test(row.symbol)) continue;
      const item = catalogItem(row.symbol, row.name, node === "hs_a" ? "stock" : "etf");
      if (item) listed.set(item.symbol, item);
    }
  });
  const directoryReady = countsReady && complete === pages.length && listed.size === expected;
  for (const item of items.values()) {
    if (item.currency === "CNY" && item.kind !== "fund" && !listed.has(item.symbol)) listed.set(item.symbol, item);
  }
  const codes = [...listed.keys()].sort();
  const groups = [];
  for (let i = 0; i < codes.length; i += 100) groups.push(codes.slice(i, i + 100));
  const quoted = await batches(groups, async group => {
    const quotes = await get("https://hq.sinajs.cn/list=" + group.join(","), "gb18030");
    if ((quotes.match(/hq_str_/g) || []).length !== group.length) throw Error("Missing quotes");
    applySinaCloses(quotes, listed, Date.now());
  });
  for (const item of listed.values()) items.set(item.symbol, mergeCatalogItem(items.get(item.symbol), item));
  console.log("Sina pages", complete, "/", pages.length, "quote batches", quoted, "/", groups.length);
  return directoryReady && quoted === groups.length;
}

async function collectMarkets() {
  const us = parseUsDirectory(await get("https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt"));
  if (!us.length) throw Error("Missing US directory");
  for (const item of us) items.set(item.symbol, item);
}
async function collectFunds() {
  const text = await get("https://fund.eastmoney.com/Data/Fund_JJJZ_Data.aspx?t=1&lx=1&letter=&gsid=&text=&sort=zdf,desc&page=1,50000&dt=");
  const funds = parseFundTable(text, Date.now());
  if (!funds.length) throw Error("Missing daily NAV table");
  for (const item of funds) items.set(item.symbol, mergeCatalogItem(items.get(item.symbol), item));
  fundsAt = Date.now();
}

// QDII NAVs can arrive after they roll off the two-column table. Supplement all
// Nasdaq-linked RMB share classes from the public directory, independent of any personal holdings.
async function collectDelayed() {
  const funds = [...items.values()].filter(item => item.kind === "fund" && /纳斯达克|纳指/.test(item.name));
  if (!funds.length) return;
  let count = 0;
  await batches(funds, async item => {
    const updated = await loadCatalogHistory(item);
    if (updated === item) return;
    items.set(item.symbol, updated);
    count++;
  }, 2);
  delayedAt = Date.now();
  console.log("Nasdaq fund histories", count, "/", funds.length);
}

// A new close triggers collection once. Partial outages are retried hourly. NAV disclosures arrive throughout the day.
const closeTime = Date.parse(today + "T15:15:00+08:00");
const newClose = now >= closeTime && marketAt < closeTime;
const retry = now - marketAt >= 3600000;
const refreshMarkets = force || newClose || retry && (!previous.at(-1)?.complete || now - marketAt >= 86400000);
let complete = previous.at(-1)?.complete === true;
const tasks = [];
if (refreshMarkets) {
  tasks.push(Promise.allSettled([collectListed(), collectMarkets()]).then(results => {
    for (const result of results) if (result.status === "rejected") console.warn(result.reason.message);
    complete = results.every(result => result.status === "fulfilled" && result.value !== false);
    marketAt = Date.now();
    if (!complete) console.warn("Some market batches failed. Retaining older dated data and retrying in one hour.");
  }));
}
tasks.push((async () => {
  if (force || now - fundsAt >= 3600000) await collectFunds().catch(error => console.warn("Fund catalog unavailable:", error.message));
  if (force || now - delayedAt >= 8 * 3600000) await collectDelayed();
})());
await Promise.all(tasks);
if (!items.size) throw Error("No validated public catalog available");
const ordered = [...items.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
const rows = encodeCatalog(ordered);
const checkedAt = new Date(Math.max(marketAt, fundsAt, delayedAt) || now).toISOString();
writeFileSync(file, JSON.stringify({ checkedAt, marketAt, fundsAt, delayedAt, complete, rows }));
console.log("Catalog", rows.length, "entries,", rows.filter(row => row[3].length).length, "with dated fallback prices.");
