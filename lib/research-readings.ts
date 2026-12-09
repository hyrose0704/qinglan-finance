export interface Reading {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  firstSeenAt: string;
  lessonId: string;
  guide: string;
}

export interface Readings {
  version: 1;
  checkedAt: string;
  items: Reading[];
  sources: {
    source: string;
    status: "ok" | "unavailable";
    lastSuccessAt: string | null;
  }[];
}

// The same checks run in the mini program, where the browser URL constructor is optional.
export const readingSources = [
  {
    source: "中国人民银行",
    feed: "https://www.pbc.gov.cn/zhengcehuobisi/125207/125227/125957/index.html",
    article: /^https:\/\/www\.pbc\.gov\.cn\/zhengcehuobisi\/125207\/125227\/125957\/[\w/-]+\/index\.html$/,
    format: "html",
  },
  {
    source: "国家统计局",
    feed: "https://www.stats.gov.cn/sj/sjjd/",
    article: /^https:\/\/www\.stats\.gov\.cn\/sj\/sjjd\/\d{6}\/t\d{8}_\d+\.html$/,
    format: "html",
  },
  {
    source: "国际清算银行",
    feed: "https://www.bis.org/doclist/bis_fsi_publs.rss",
    article: /^https:\/\/www\.bis\.org\/(?:publications|publ|bcbs|fsi)\/[\w./~-]+$/,
    format: "rss",
  },
  {
    source: "美联储研究札记",
    feed: "https://www.federalreserve.gov/feeds/feds_notes.xml",
    article: /^https:\/\/www\.federalreserve\.gov\/econres\/notes\/feds-notes\/[\w-]+\.html$/,
    format: "rss",
  },
  {
    source: "欧洲央行",
    feed: "https://www.ecb.europa.eu/rss/pub.html",
    article: /^https:\/\/www\.ecb\.europa\.eu\/(?:pub|press)\/[\w./~-]+\.(?:pdf|html)$/,
    format: "rss",
  },
];

function instant(value: unknown): number {
  if (typeof value !== "string") return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
}

function plain(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit &&
    !/[<>\u0000-\u001f\u007f]/.test(value);
}

function validItem(item: Reading, checked: number): boolean {
  if (!item || !plain(item.url, 600) || item.url.includes("..")) return false;
  const spec = readingSources.find(entry => entry.source === item.source);
  return !!spec?.article.test(item.url) &&
    plain(item.title, 350) && plain(item.guide, 350) &&
    plain(item.lessonId, 80) && /^[a-z0-9-]+$/.test(item.lessonId) &&
    instant(item.publishedAt) <= instant(item.firstSeenAt) && instant(item.firstSeenAt) <= checked;
}

export function readReadings(value: unknown, now: number): Readings | null {
  const raw = value as Partial<Readings> | null;
  if (raw?.version !== 1 || !raw.checkedAt || !Array.isArray(raw.items) || !Array.isArray(raw.sources)) return null;
  const checked = instant(raw.checkedAt);
  if (!Number.isFinite(now) || !(checked <= now) || raw.items.length > 1000) return null;

  const sources = readingSources.map(({ source }): Readings["sources"][number] => {
    const state = raw.sources!.find(row => row?.source === source);
    const lastSuccessAt = state && instant(state.lastSuccessAt) <= checked ? state.lastSuccessAt : null;
    return { source, status: state?.status === "ok" && lastSuccessAt ? "ok" : "unavailable", lastSuccessAt };
  });

  const items: Reading[] = [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const valid = raw.items.filter(row => validItem(row, checked));
  valid.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.firstSeenAt.localeCompare(b.firstSeenAt));
  for (const row of valid) {
    const count = counts.get(row.source) || 0;
    if (seen.has(row.url) || count >= 24) continue;
    seen.add(row.url);
    counts.set(row.source, count + 1);
    items.push(row);
  }
  if (raw.items.length && !items.length) return null;
  return { version: 1, checkedAt: raw.checkedAt, items, sources };
}

export function readingsAt(snapshot: Readings | null, cutoff: string): Reading[] {
  const end = Date.parse(cutoff);
  return (snapshot?.items || []).filter(item =>
    Date.parse(item.publishedAt) <= end && Date.parse(item.firstSeenAt) <= end);
}
