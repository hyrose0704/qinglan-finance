import { beijingDay, shiftDay } from "./domestic-gold.ts";
import { BRIEF_SOURCES, morningWindow, type MorningEdition } from "./morning-brief.ts";
import { chinaUniverse } from "./china-radar.ts";
import { universe } from "./market-radar.ts";

const providers = {
  sina: ["新浪财经", "finance.sina.com.cn"],
  notice: ["东方财富 · 公司公告", "data.eastmoney.com"],
  fund: ["东方财富 · 基金公告", "data.eastmoney.com"],
  pboc: ["中国人民银行", "www.pbc.gov.cn"],
  gov: ["中国政府网", "www.gov.cn"],
  cnbc: ["CNBC", "www.cnbc.com"],
  fed: ["美联储", "www.federalreserve.gov"],
  cpi: ["美国劳工统计局", "www.bls.gov"],
} as const;
type Provider = keyof typeof providers;

export interface SecurityEvent {
  provider: Provider;
  title: string;
  url: string;
  publishedAt: string;
  symbols?: string[];
}
export interface SecurityNews {
  checkedAt: string;
  events: SecurityEvent[];
  unavailable: string[];
}
interface Subject {
  symbol: string;
  name: string;
  peer?: string;
  watch?: string;
  currency: "CNY" | "USD";
  kind: "stock" | "etf" | "fund" | "index";
}

function validEvent(event: SecurityEvent, now: number) {
  if (!event || !Object.hasOwn(providers, event.provider) || typeof event.title !== "string"
    || !event.title.trim() || event.title.length > 160 || typeof event.url !== "string" || event.url.length > 550
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(event.publishedAt)
    || !(Date.parse(event.publishedAt) <= now)) return false;
  try {
    const url = new URL(event.url);
    if (url.protocol !== "https:" || url.host !== providers[event.provider][1] || url.username || url.password) return false;
  } catch { return false; }
  if (event.provider === "notice" || event.provider === "fund") {
    return Array.isArray(event.symbols) && event.symbols.length > 0 && event.symbols.length <= 100 &&
      event.symbols.every(code => /^(sh|sz|bj|fund)\d{6}$/.test(code));
  }
  return event.symbols === undefined;
}

const policy = /央行|人民银行|美联储|证监会|国务院|财政部|发改委|工信部|医保局|金融监管总局|关税|监管新规|降准|降息|加息|补贴政策|货币政策|财政政策|\bfed\b|tariff|monetary policy|interest rate/i;
const material = /业绩|利润|营收|分红|分配|回购|增持|减持|停牌|复牌|立案|调查|处罚|重组|收购|中标|重大合同|风险提示|溢价|申购|赎回|限购|清算|违约|earnings|guidance|buyback|probe/i;

// Bound each calendar day's public sample independently of anyone's watchlist.
export function buildSecurityNews(events: SecurityEvent[], now: number, unavailable: string[]): SecurityNews {
  const first = morningWindow(now).reviewDate;
  const earliest = Date.parse(shiftDay(first, -6) + "T00:00:00+08:00");
  const unique = new Map<string, SecurityEvent>();
  for (const event of events) {
    if (!unique.has(event?.url) && validEvent(event, now) && Date.parse(event.publishedAt) >= earliest) unique.set(event.url, event);
  }
  const groups = new Map<string, SecurityEvent[]>();
  for (const event of unique.values()) {
    // A burst of later stories must not displace a published issue's morning evidence.
    const time = Date.parse(event.publishedAt), date = beijingDay(time);
    const key = date + event.provider + (time <= Date.parse(date + "T09:00:00+08:00") ? "am" : "later");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(event);
  }
  const kept: SecurityEvent[] = [];
  for (const group of groups.values()) {
    const provider = group[0].provider;
    const limit = provider === "notice" ? 160 : provider === "fund" ? 80 : 150;
    const priority = (event: SecurityEvent) => Number(material.test(event.title)) + Number(policy.test(event.title));
    group.sort((a, b) => priority(b) - priority(a) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    const seen = new Set<string>();
    for (const event of group) {
      const key = event.symbols?.[0] ?? event.title;
      if (seen.has(key)) continue;
      seen.add(key);
      kept.push(event);
      if (seen.size >= limit) break;
    }
  }
  return { checkedAt: new Date(now).toISOString(), events: kept, unavailable };
}

export function readSecurityNews(value: unknown, now: number): SecurityNews | null {
  const data = value as SecurityNews;
  if (!Array.isArray(data?.events) || !(Date.parse(data.checkedAt) <= now + 60000)
    || !Array.isArray(data.unavailable) || !data.unavailable.every(label => typeof label === "string" && label.length < 80)) return null;
  return { ...data, events: data.events.filter(event => validEvent(event, Math.min(now, Date.parse(data.checkedAt)))) };
}

function compactTitle(value: unknown) {
  return typeof value === "string" ? value.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 158) : "";
}

export function parseSinaNews(payload: unknown): SecurityEvent[] {
  const rows = (payload as { result?: { data?: { title: string; url: string; ctime: string }[] } })?.result?.data;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => /^\d{10}$/.test(row?.ctime) ? [{
    provider: "sina" as const, title: compactTitle(row.title), url: row.url,
    publishedAt: new Date(Number(row.ctime) * 1000).toISOString(),
  }] : []);
}

interface Notice {
  title: string;
  art_code: string;
  display_time: string;
  codes: { stock_code: string; market_code: string }[];
}

export function parseNotices(payload: unknown, provider: "notice" | "fund"): SecurityEvent[] {
  const rows = (payload as { data?: { list?: Notice[] } })?.data?.list;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    // The nominal notice date often differs from when the disclosure became visible.
    const time = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(?::(\d{3}))?$/.exec(row?.display_time);
    if (!time || !/^AN\d+$/.test(row.art_code) || !Array.isArray(row.codes)) return [];
    const stamp = Date.parse(time[1] + "T" + time[2] + "." + (time[3] || "000") + "+08:00");
    if (!Number.isFinite(stamp) || beijingDay(stamp) !== time[1]) return [];
    const symbols = row.codes.flatMap(({ market_code, stock_code }) => {
      if (!/^\d{6}$/.test(stock_code)) return [];
      if (market_code === "150" && provider === "fund") return ["fund" + stock_code];
      if (market_code === "1") return ["sh" + stock_code];
      if (market_code === "0") return [(/^[489]/.test(stock_code) ? "bj" : "sz") + stock_code];
      return [];
    });
    if (!symbols.length) return [];
    const code = symbols[0].slice(-6);
    return [{ provider, symbols: [...new Set(symbols)], title: compactTitle(row.title), publishedAt: new Date(stamp).toISOString(),
      url: "https://data.eastmoney.com/notices/detail/" + code + "/" + row.art_code + ".html" }];
  });
}

export function parseOfficialPage(provider: "gov" | "pboc", url: string, html: string): SecurityEvent[] {
  const title = compactTitle(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]).split("_")[0];
  const match = provider === "gov"
    ? html.match(/name=["']firstpublishedtime["']\s+content=["'](\d{4}-\d\d-\d\d)[ -](\d\d:\d\d:\d\d)/i)
    : html.match(/文章来源[\s\S]{0,450}?(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)\s*<\/td>/);
  if (!title || !match) return [];
  const time = Date.parse(match[1] + "T" + match[2] + "+08:00");
  return Number.isFinite(time) && beijingDay(time) === match[1]
    ? [{ provider, url, title, publishedAt: new Date(time).toISOString() }] : [];
}

const peers = new Map([...chinaUniverse, ...universe].map(item => [item.symbol, item.name]));
const aliases: Record<string, RegExp> = {
  NVDA: /英伟达|\bnvidia\b/i, TSLA: /特斯拉|\btesla\b/i, AAPL: /苹果公司|苹果股|\bapple\b/i,
  MSFT: /微软|\bmicrosoft\b/i, GOOGL: /谷歌|\b(?:google|alphabet)\b/i, AMZN: /亚马逊|\bamazon\b/i,
  AMD: /超威半导体|\bamd\b/i, AVGO: /博通|\bbroadcom\b/i, META: /\bmeta platforms\b/i,
  TSM: /台积电|\btsmc\b/i, MU: /美光|\bmicron\b/i, INTC: /英特尔|\bintel\b/i,
};
const themes: [RegExp, string][] = [
  [/纳斯达克|纳指|NASDAQ|\bQQQM?\b/i, "纳指基金会受权重股和估值变化影响。核对成分贡献，人民币份额还需对照汇率与净值所属日。"],
  [/标普\s*500|S&P\s*500|\bSPY\b/i, "对照指数权重和上涨覆盖面，再核查基金跟踪偏差。"],
  [/芯片|半导体|晶圆|光刻|英伟达|nvidia|semiconductor|\bchips?\b/i, "出口限制、订单与库存会改变收入预期。核对受影响的产品和地区，再看同行是否同步。"],
  [/人工智能|算力|数据中心|光模块|\bAI\b|data cent(?:er|re)/i, "算力投入可能增加设备订单，也会推高云厂商折旧。结合订单兑现和毛利率判断受益环节。"],
  [/黄金|金价|贵金属|\bgold\b/i, "利率、美元及避险需求均可影响金价。境内基金还要核对人民币汇率与场内折溢价。"],
  [/银行板块|银行股|商业银行|净息差|银行ETF|\bbanks?\b/i, "利率调整会改变贷款收益与存款成本，两端重定价速度决定净息差变化。"],
  [/地产|房地产|楼市|房贷|住房/i, "融资与购房政策可能改变销售和回款，核对覆盖城市、实施时间及债务到期情况。"],
  [/新能源车|新能源汽车|电动车|动力电池|特斯拉|tesla/i, "补贴、销量和降价会共同影响利润，核对交付量与单车毛利的变化。"],
  [/创新药|医药|医保|集采|制药|医疗/i, "审批、支付和采购规则会改变产品销量与售价，需核查实际覆盖品种。"],
  [/光伏|太阳能|硅料/i, "装机需求、产能利用率和原料价格会影响产业链各环节利润，核对组件报价与库存。"],
  [/石油|原油|油价|crude oil/i, "油价变化对上游收入与下游成本的影响不同，核对供给、库存与炼化价差。"],
  [/煤炭|煤价|动力煤/i, "煤价会改变矿企收入与火电成本，核对长协占比和库存。"],
  [/白酒|酒类|茅台/i, "批价、渠道库存和回款会影响盈利预期，可对照实际销量。"],
  [/券商|证券公司|证券ETF|资本市场改革/i, "交易规则或资金流变化可能影响成交和经纪收入，核对两市成交额与融资余额。"],
  [/国债|债券|债基|treasur(?:y|ies)/i, "收益率上行通常压低存量债券价格，久期越长越敏感。再核对信用利差和实际持仓期限。"],
];

function mechanism(title: string, context: string) {
  if (/逆回购|公开市场操作/.test(title)) return "央行操作会影响短期资金供给。对照当日到期量计算净投放，再看银行间利率是否变化。";
  if (/停牌|复牌/.test(title) && !/基金|ETF|申赎|溢价/i.test(title)) return "核对停复牌原因和生效日。停牌期间缺少成交价，复牌时可能集中反映新信息。";
  if (/限购|申购|赎回|溢价|停牌/.test(title)) return "申赎限制或停牌可能影响套利与流动性。核对生效日、场内价格和对应净值，避免把溢价变化归给底层资产。";
  if (/分红|分配|除权|除息/.test(title)) return "核对权益登记日、除息日和每份分配额。价格回落可能包含现金分配，需把到账金额一起计算。";
  if (/业绩|利润|营收|earnings|guidance|forecast/i.test(title)) return "收入、利润或指引会改变盈利预期。核对实际数据与此前预期的差距，并剔除一次性损益。";
  if (/回购|增持|减持|buyback/i.test(title)) return "持股变化可能影响供需和市场预期。区分计划与实际成交，核对规模占流通股比例及执行期限。";
  if (/重组|并购|收购|定增|发行股份/.test(title)) return "交易可能改变盈利和股本。核对对价、摊薄幅度、审批进度及终止条件。";
  if (/立案|调查|处罚|诉讼|probe/i.test(title)) return "监管或诉讼消息可能改变风险溢价。核对涉及主体、程序阶段和预计损失。";
  if (/关税|tariff/i.test(title)) return "核对适用品类、税率与生效时间，再看海外收入占比和成本转嫁能力。";
  if (/降准|降息|加息|利率|美联储|通胀|inflation|interest rates?|\bfed\b|fomc/i.test(title)) {
    return /银行/.test(context) ? "利率变化可能同时影响贷款收益和存款成本，净影响取决于重定价节奏。"
      : /国债|债券|债基/.test(context) ? "若政策使市场收益率下行，长久期债券通常更受益。需同时观察信用利差。"
      : "政策与通胀消息会改变利率预期，进而影响融资成本和估值。核对实际决定与预期差异，再看债券收益率是否响应。";
  }
  return themes.find(([pattern]) => pattern.test(context) && pattern.test(title))?.[1]
    || "核对原文中的适用对象、生效时间和金额，再与同期同行走势及成交变化对照。";
}

const ny = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
function timing(item: Subject, publishedAt: string, date: string) {
  if ([0, 6].includes(new Date(date).getUTCDay())) return "周末跟踪";
  if (item.kind === "fund") return "需核对基金估值时点";
  if (item.currency === "CNY") {
    return Date.parse(publishedAt) < Date.parse(date + "T15:00:00+08:00") ? "境内常规收盘前" : "收盘后，仅供后续跟踪";
  }
  const parts = Object.fromEntries(ny.formatToParts(new Date(publishedAt)).map(part => [part.type, part.value]));
  const day = [parts.year, parts.month, parts.day].join("-");
  if (day > date || day === date && Number(parts.hour) >= 16) return "收盘后，仅供后续跟踪";
  if (day === date && Number(parts.hour) >= 13) return "需核对美股提前收盘";
  if (day < date && Number(parts.hour) < 16) return "较早消息，仅作背景";
  return "美股常规收盘前";
}

function relation(item: Subject, event: SecurityEvent, context: string) {
  const { title, provider } = event;
  if (event.symbols) return event.symbols.includes(item.symbol) ? "直接公告" : null;
  const ticker = item.symbol.toUpperCase();
  const named = aliases[ticker]?.test(title) ?? (item.name.length >= 2 && title.includes(item.name));
  const tickerMention = item.currency === "USD" && /^[A-Z]{2,6}$/.test(ticker)
    && new RegExp("(?:\\$|\\b(?:NASDAQ|NYSE)[: ]+)" + ticker + "\\b", "i").test(title);
  if (((item.kind === "stock" || item.kind === "fund") && named) || tickerMention) {
    if (item.currency === "CNY" && /港元|港股|联交所|H股/i.test(title)) return "同名或跨市场报道";
    return "标的报道";
  }
  const related = themes.some(([pattern]) => pattern.test(context) && pattern.test(title));
  const official = ["pboc", "gov", "fed", "cpi"].includes(provider);
  const rates = /利率|美联储|降准|降息|加息|货币政策|公开市场操作|fomc|\bfed\b|interest rates?/i.test(title);
  const overseas = item.currency === "USD" || /纳指|纳斯达克|标普|黄金|美股|美元|港股/.test(context);
  const domestic = item.currency === "CNY" && !/纳指|纳斯达克|标普/.test(context);
  const usPolicy = /美联储|fomc|\bfed\b|美国利率/i.test(title);
  const cnPolicy = provider === "pboc" || /中国人民银行|中国央行|人民银行|国内降准|贷款市场报价利率|逆回购操作|\bLPR\b/i.test(title);
  const macro = rates && (usPolicy && overseas || cnPolicy && domestic);
  if (!related && !macro && !(overseas && (provider === "fed" || provider === "cpi"))) return null;
  if (official) return "政策与数据原文";
  if (policy.test(title)) return "政策报道";
  return "行业或指数线索";
}

export function securityInsights(item: Subject, edition: MorningEdition, snapshot: SecurityNews | null) {
  const context = [item.name, item.symbol, peers.get(item.peer || ""), /银行/.test(item.name) ? "银行股" : ""].join(" ");
  const start = Date.parse(edition.reviewDate + "T00:00:00+08:00"), end = Date.parse(edition.cutoff);
  const all = [...(snapshot?.events || [])];
  for (const row of edition.news) {
    if (BRIEF_SOURCES.some(source => source.id === row.sourceId)) {
      all.push({ title: row.title, provider: row.sourceId as Provider, url: row.url, publishedAt: row.publishedAt });
    }
  }
  const candidates = all.flatMap(event => {
    if (Date.parse(event.publishedAt) < start || !validEvent(event, end)) return [];
    const scope = relation(item, event, context);
    if (!scope) return [];
    const label = timing(item, event.publishedAt, edition.reviewDate);
    const before = label.endsWith("收盘前");
    const direct = scope === "直接公告" || scope === "标的报道";
    const thematic = themes.some(([pattern]) => pattern.test(context) && pattern.test(event.title));
    const broad = !direct && !thematic && scope === "政策报道";
    const score = (direct ? 16 : scope === "政策与数据原文" ? 11 : thematic ? 7 : 1)
      + (before ? 3 : 0) + Number(material.test(event.title));
    return [{ ...event, source: providers[event.provider][0], scope, timing: label, before, direct, broad, score, analysis: mechanism(event.title, context) }];
  }).sort((a, b) => b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const selected: typeof candidates = [];
  const add = (event?: typeof candidates[number]) => {
    if (event?.broad && selected.some(old => old.broad)) return;
    if (event && !selected.some(old => old.url === event.url || old.title === event.title)) selected.push(event);
  };
  add(candidates[0]);
  add(candidates.find(row => row.scope.startsWith("政策")));
  add(candidates.find(row => row.before && !row.direct));
  for (const event of candidates) if (selected.length < 4) add(event);
  const direct = selected.some(row => row.before && row.direct);
  const summary = direct ? "复盘日常规收盘前有直接相关消息。可对照发布时间、价格反应与同行表现，判断消息能否解释部分波动。"
    : selected.some(row => row.before) ? "收盘前有行业或政策线索，尚缺能确认该标的具体驱动的直接证据。"
    : selected.length ? "匹配到的消息需要结合交易或估值时点核对。盘后发布的信息仅供后续跟踪。"
    : "本期公开样本中未找到时间和主题均匹配的消息，具体涨跌原因暂待核实。";
  const watch = item.watch || (item.kind === "stock" ? "核对公司公告、盈利预期与同行走势，观察相对强弱能否延续。"
    : item.kind === "fund" ? "核对净值所属日、持仓行业、分红和申赎规则，再与同日基准比较。"
    : "核对成分权重与行业表现，观察涨跌是否集中在少数标的。");
  const gaps = ["新闻与公告为公开来源样本，按代码、名称和主题匹配。政策报道需核对正式文件，盘后信息仅用于后续观察。"];
  if (!snapshot) gaps.push("补充新闻库暂不可用，目前仅匹配本期晨报收录的消息。");
  else if (snapshot.unavailable.length) gaps.push("最近一次未完整采集" + snapshot.unavailable.join("、") + "。");
  return { summary, watch, evidence: selected, gaps };
}
