import { readFile, writeFile, rename } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { readReadings, readingSources } from "../lib/research-readings.ts";

const page = "https://hyrose0704.github.io/qinglan-finance/readings.json";
const file = "public/readings.json";
const hour = 3_600_000;

// These are questions prompted by the title. Only the linked author can supply the findings.
const topics = [
  [/商品住宅销售价格|住宅销售价格指数|房价指数|\b(?:house|housing) price(?:s| index)?\b/i, "housing-price-index", "先核对统计月份、城市范围和新房或二手房口径。将同比和环比分开读，再查成交面积与房源结构。地产股的单日涨跌不能直接换算成住宅价格变化。"],
  [/\bgold\b|黄金/i, "gold-premium", "核对研究讨论的是储备数量、估值还是实际买卖。看国内金价时，用同一时刻的美元金价、汇率和境内溢价逐项复算。"],
  [/货币政策执行报告/, "macro-transmission", "对照上季报告，标出政策利率、贷款加权利率和信贷需求的变化。结合持仓公司的融资期限，判断利息成本何时可能变化。"],
  [/采购经理|工业生产|工业企业利润|国民经济运行|国内生产总值|\bgdp\b/i, "cycle-normalization", "核对数据是单月还是累计。把订单、产量和利润放在同一周期，再用持仓公司的行业与收入结构检查全国趋势能否解释它的盈利。"],
  [/消费市场|社会消费品|零售|投资数据|房地产|tariffs?|global trade|supply chains?/i, "revenue-drivers", "先定位受影响的行业和地区，再拆销量、售价与汇率。用公司分部收入估计敞口，下一次财报核对订单和收入兑现情况。"],
  [/工业生产者价格|大宗商品|\bnatural gas\b|input costs?/i, "gross-margin", "比较行业出厂价和原料价格。再查公司能否调价、库存周转需要多久，判断成本变化可能在哪个季度进入毛利。"],
  [/通胀|居民消费价格|\b(?:CPI|PPI)\b|inflation/i, "inflation-base", "把同比拆成当月变化和去年基数，再核对核心分项。判断利率影响时，另看公告前预期与公告后债券收益率。"],
  [/\bfx\b|exchange rate|foreign currency|\bdollar\b|汇率/i, "fx-attribution", "先查论文用哪种汇率和计价货币。核对海外基金是否对冲，再把标的收益与美元兑人民币变动复合，比较同区间人民币净值。"],
  [/\brepo\b|haircuts?|funding liquidity|liquidity signals?|collateral/i, "repo-liquidity", "同时看融资利率、成交量和担保品折扣。若资金持续变贵，核对杠杆持仓的追加保证金需求和可动用现金。"],
  [/term structure|yield curve|treasury issuance|government bonds?/i, "yield-curve", "比较同一币种的短端和长端收益率变化，核对债券发行节奏与政策预期。持有债基时，按组合久期估算同幅利率变动的影响。"],
  [/real rates?|real yields?|interest rates?/i, "real-yields", "把名义收益率与同期限通胀预期放在一起看。若实际利率变化，再分别检验黄金的持有成本和成长股的折现率假设。"],
  [/passive investing|index funds?|\betfs?\b/i, "index-lookthrough", "核对指数权重、调仓规则与基金披露。把多只基金穿透到同一公司或行业，估计共同持仓遇到冲击时的影响。"],
  [/artificial intelligence|\bAI adoption\b|innovation|semiconductors?/i, "research-capitalization", "把行业技术投入与企业自由现金流分开核对。查研发支出、资本开支和新增收入，再比较不同回收期下的估值。"],
  [/credit risk|private credit|credit spread|securitisation/i, "credit-spreads", "对照同币种、同期限的低风险债券拆出信用利差，再查违约和流动性指标，判断持有的债券或借款企业受哪一项影响。"],
  [/monetary policy|policy surprise|central bank.{0,20}balance sheet/i, "policy-surprise", "记下决策前市场预期、实际政策和后续指引，按公布时间对齐短端利率与持仓行情。若价格提前变动，检查预期是否早已调整。"],
  [/financial stability|stress test|scenario simulator|semiliquid funds?|quarterly review/i, "portfolio-stress", "先找出研究设定的冲击幅度与时间范围。改用自己的持仓权重分别计算，再检验多类资产同时下跌时需要多少流动资金。"],
  [/banking|bank profitability|bank solvency/i, "bank-book-value", "对照持有银行的息差、拨备、资本充足率和可持续净资产收益率。核对研究样本的监管要求与贷款结构是否相近。"],
];

function clean(text) {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, " ").trim();
}

function tag(body, name) {
  return clean(body.match(new RegExp("<" + name + ">([\\s\\S]*?)</" + name + ">", "i"))?.[1] || "");
}

function rssEntries(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return [];
  return [...text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(([, body]) => ({
    title: tag(body, "title").replace(/^FEDS Note:\s*/i, ""),
    link: tag(body, "link"),
    date: tag(body, "pubDate") || tag(body, "dc:date"),
  }));
}

function domesticEntries(text) {
  const rows = [];
  for (const [, attrs, date] of text.matchAll(/<a\b([^>]+)>[^<]*<\/a>\s*<span\b[^>]*>\s*(\d{4}-\d\d-\d\d)\s*<\/span>/gi)) {
    const title = clean(attrs.match(/\btitle=["']([^"']+)["']/i)?.[1] || "");
    const link = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    // These indexes give only a Beijing calendar day. Use day end as a conservative bound.
    if (link) rows.push({ title, link, date: date + "T23:59:59.999+08:00" });
  }
  return rows;
}

function publicationTime(date) {
  // Reject impossible dates that Date.parse would roll into the following month.
  const iso = date.match(/^(\d{4}-\d\d-\d\d)T\d\d:\d\d:\d\d(?:\.\d+)?(Z|[+-]\d\d:\d\d)$/);
  const rss = date.match(/^(?:\w{3}, )?(\d{1,2} \w{3} \d{4}) \d\d:\d\d:\d\d (GMT|UTC|[+-]\d{4})$/);
  if (!iso && !rss) return NaN;
  const day = iso ? iso[1] : rss[1].padStart(11, "0");
  const midnight = new Date(iso ? day + "T00:00:00Z" : day + " 00:00:00 GMT");
  if (!Number.isFinite(midnight.getTime())) return NaN;
  const normalized = iso ? midnight.toISOString().slice(0, 10) : midnight.toUTCString().slice(5, 16);
  return normalized === day ? Date.parse(date) : NaN;
}

export function parseReadings(spec, text, now) {
  const rows = spec.format === "html" ? domesticEntries(text) : rssEntries(text);
  const items = [];
  for (const { title, link, date } of rows) {
    const topic = topics.find(([pattern]) => pattern.test(title));
    if (!topic || !link) continue;
    const time = publicationTime(date);
    if (!Number.isFinite(time) || time > now) continue;
    let url;
    try {
      url = new URL(link, spec.feed);
      url.pathname = url.pathname.replace(/^\/+/, "/");
    } catch { continue; }
    items.push({
      source: spec.source, title, url: url.href, publishedAt: new Date(time).toISOString(),
      firstSeenAt: new Date(now).toISOString(), lessonId: topic[1], guide: topic[2],
    });
  }
  return readReadings({ version: 1, checkedAt: new Date(now).toISOString(), sources: [], items }, now)?.items || [];
}

// A new daily search starts with the first deployment after 06:00 Asia/Shanghai.
const cycle = time => Math.floor((time + 2 * hour) / (24 * hour));

export function dueSources(previous, now) {
  if (!previous || cycle(now) !== cycle(Date.parse(previous.checkedAt))) return readingSources;
  if (now - Date.parse(previous.checkedAt) < 2 * hour) return [];
  return readingSources.filter(spec => previous.sources.find(row => row.source === spec.source)?.status !== "ok");
}

export function refreshReadings(previous, results, now) {
  const checkedAt = new Date(now).toISOString();
  const items = new Map((previous?.items || []).map(item => [item.url, item]));
  const sources = readingSources.map(({ source }) => {
    const prior = previous?.sources.find(row => row.source === source);
    const unavailable = { source, status: "unavailable", lastSuccessAt: prior?.lastSuccessAt || null };
    if (!results.has(source)) return prior || unavailable;
    const rows = results.get(source);
    if (!rows?.length) return unavailable;
    for (const row of rows) {
      const old = items.get(row.url);
      if (!old || row.publishedAt > old.publishedAt) items.set(row.url, row);
    }
    return { source, status: "ok", lastSuccessAt: checkedAt };
  });
  // The same paper may appear in several institutions' feeds. Keep its first observed edition.
  const unique = new Map();
  const ordered = [...items.values()].sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt));
  for (const item of ordered) {
    const topic = topics.find(([pattern]) => pattern.test(item.title));
    const key = item.title.toLowerCase().replace(/[\s:]+/g, "");
    if (!topic || unique.has(key)) continue;
    unique.set(key, { ...item, lessonId: topic[1], guide: topic[2] });
  }
  return readReadings({ version: 1, checkedAt, sources, items: [...unique.values()] }, now);
}

async function download(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "QinglanFinance/1.0 (public research reader)" },
    redirect: "error", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  const text = await response.text();
  if (text.length > 1_500_000) throw Error("oversized publication index");
  return text;
}

async function publishedSnapshot() {
  for (const url of [page, page + "?retry=" + Date.now()]) {
    try {
      const snapshot = readReadings(JSON.parse(await download(url)), Date.now());
      if (snapshot) return snapshot;
    } catch { /* Retry a transient Pages or cache failure once. */ }
  }
  console.warn("Published reading archive unavailable. Using the bundled snapshot and dated source updates.");
  return null;
}

async function main() {
  const existing = await Promise.allSettled([
    readFile(file, "utf8").then(text => readReadings(JSON.parse(text), Date.now())),
    publishedSnapshot(),
  ]);
  const snapshots = existing.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : []);
  let snapshot = snapshots.sort((a, b) => b.checkedAt.localeCompare(a.checkedAt))[0];
  const due = process.argv.includes("--force") ? readingSources : dueSources(snapshot, Date.now());
  if (due.length) {
    const results = await Promise.allSettled(due.map(async spec =>
      parseReadings(spec, await download(spec.feed), Date.now())));
    const updates = new Map();
    for (const [index, result] of results.entries()) {
      const source = due[index].source;
      const rows = result.status === "fulfilled" ? result.value : [];
      if (!rows.length) console.warn(source, "collection unavailable, retaining earlier dated entries");
      updates.set(source, rows);
    }
    snapshot = refreshReadings(snapshot, updates, Date.now());
  }
  if (!snapshot) throw Error("Reading snapshot validation failed");
  await writeFile(file + ".tmp", JSON.stringify(snapshot, null, 2) + "\n");
  await rename(file + ".tmp", file);
  console.log("Research library:", snapshot.checkedAt, snapshot.items.length, "items,", due.length, "sources queried");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
