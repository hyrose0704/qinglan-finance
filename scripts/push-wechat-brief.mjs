import { pathToFileURL } from "node:url";
import { beijingDay } from "../lib/domestic-gold.ts";
import {
  BRIEF_SOURCES,
  buildMorningEdition,
  morningWindow,
  parseMorningFeed,
  readBriefArchive,
} from "../lib/morning-brief.ts";

const site = "https://hyrose0704.github.io/qinglan-finance/";

async function readPublicText(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "QinglanFinance/1.0 (public news digest)",
      Referer: new URL(url).origin + "/",
    },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

export async function loadEdition(now, read = readPublicText) {
  const { date } = morningWindow(now);
  let published;
  try {
    const archive = readBriefArchive(JSON.parse(await read(site + "brief.json")), now);
    published = archive?.editions.find(edition => edition.date === date);
  } catch {
    // The published edition may be unavailable at the morning cutoff.
  }
  if (published?.news.length) return published;

  const feeds = await Promise.allSettled(BRIEF_SOURCES.map(source => read(source.feed)));
  const news = [];
  const sources = feeds.map((result, index) => {
    const { id } = BRIEF_SOURCES[index];
    const available = result.status === "fulfilled" && /<(?:rss|channel)\b/i.test(result.value);
    const articles = available ? parseMorningFeed(result.value, id, now) : [];
    news.push(...articles);
    return {
      id,
      status: available ? "fetched" : "unavailable",
      checkedAt: available ? new Date(now).toISOString() : null,
      count: articles.length,
    };
  });
  if (!sources.some(source => source.status === "fetched")) {
    if (published?.sources.some(source => source.status === "fetched")) return published;
    throw new Error("今日日报与原始新闻源均未取得，未发送往期内容。");
  }
  return buildMorningEdition({ now, domestic: null, spot: [], dxy: [], nasdaq: [], news, sources });
}

function escapeMarkdown(text) {
  return text.replace(/[\\`*_{}\[\]<>]/g, "\\$&");
}

export function formatNotification(edition, test = false) {
  const title = `青览每日新闻 · ${edition.date}${test ? "（试发）" : ""}`;
  const unavailable = BRIEF_SOURCES.filter(({ id }) =>
    edition.sources.some(source => source.id === id && source.status === "unavailable")
  ).map(source => source.name);
  const lines = ["统计截至北京时间 09:00。"];
  for (const article of edition.news) {
    const source = BRIEF_SOURCES.find(({ id }) => id === article.sourceId);
    const period = article.period === "overnight" ? "隔夜" : "前一日";
    lines.push(`- ${period} · ${source.name} · [${escapeMarkdown(article.title)}](<${new URL(article.url).href}>)`);
  }
  if (!edition.news.length) lines.push("已取得的来源暂无符合晨报范围的新增新闻。");
  if (unavailable.length) lines.push(`本期暂未取得${unavailable.join("、")}的数据。`);
  lines.push(`[打开青览查看晨报](${site})`);
  return { title, desp: lines.join("\n\n") };
}

export async function sendNotification(sendKey, notification, request = fetch) {
  if (!/^SCT[A-Za-z0-9_-]{6,128}$/.test(sendKey)) {
    throw new Error("请配置 Server酱 Turbo 的 SendKey。");
  }
  let response;
  try {
    response = await request(`https://sctapi.ftqq.com/${sendKey}.send`, {
      method: "POST",
      body: new URLSearchParams({ ...notification, noip: "1" }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error("Server酱请求失败，未确认投递结果。");
  }
  if (!response.ok) throw new Error(`Server酱 HTTP ${response.status}。`);
  const reply = await response.json().catch(() => null);
  if (reply?.code !== 0) {
    throw new Error(`Server酱返回错误码 ${Number.isInteger(reply?.code) ? reply.code : "未知"}。`);
  }
}

async function main() {
  const test = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
  const sendKey = process.env.QINGLAN_WECHAT_SENDKEY?.trim();
  if (!sendKey) {
    if (test) throw new Error("GitHub Actions 尚未配置 QINGLAN_WECHAT_SENDKEY。");
    console.log("未配置微信推送密钥，今日推送已跳过。");
    return;
  }

  const now = Date.now();
  if (!test && morningWindow(now).date !== beijingDay(now)) {
    throw new Error("北京时间尚未到 09:00，未发送往期内容。");
  }
  const edition = await loadEdition(now);
  await sendNotification(sendKey, formatNotification(edition, test));
  console.log(`Server酱已受理 ${edition.date}${test ? " 的试发" : " 的每日新闻"}。`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
