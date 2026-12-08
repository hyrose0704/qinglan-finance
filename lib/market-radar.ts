import { closedUsDay } from "./ndx.ts";
import { additionalUS } from "./us-instruments.ts";

export type Group = "指数" | "个股" | "基金" | "板块";
export interface Instrument {
  symbol: string;
  name: string;
  group: Group;
  peer: string;
  watch: string;
  url?: string;
}

export const universe: Instrument[] = [
  ...additionalUS,
  { symbol: "NVDA", name: "英伟达", group: "个股", peer: "SOXX", watch: "对照云厂商的资本开支和数据中心订单，检查 GPU 需求能否转化为收入和毛利。" },
  { symbol: "AMD", name: "超威半导体", group: "个股", peer: "SOXX", watch: "核对加速卡出货指引和服务器份额，区分行业需求变化与公司竞争力变化。" },
  { symbol: "AVGO", name: "博通", group: "个股", peer: "SOXX", watch: "关注定制芯片与网络设备订单，再看软件业务的现金流能否抵消芯片周期波动。" },
  { symbol: "MSFT", name: "微软", group: "个股", peer: "XLK", watch: "比较 Azure 收入增速、资本开支与折旧。算力投入增长快于收入时，利润率可能承压。" },
  { symbol: "AAPL", name: "苹果", group: "个股", peer: "XLK", watch: "核对手机换机需求、服务收入和毛利指引，区分销量变化与产品结构变化。" },
  { symbol: "GOOGL", name: "谷歌母公司 A", group: "个股", peer: "XLC", watch: "关注搜索广告收入、云业务利润和 AI 投入，核实新产品带来的收入能否覆盖成本。" },
  { symbol: "META", name: "Meta", group: "个股", peer: "XLC", watch: "拆看广告展示量与单价，再核对算力支出和自由现金流。" },
  { symbol: "AMZN", name: "亚马逊", group: "个股", peer: "XLY", watch: "零售业务可与消费板块对照，云业务还要单看 AWS 增速、利润率和资本开支。" },
  { symbol: "TSLA", name: "特斯拉", group: "个股", peer: "XLY", watch: "结合交付量、降价幅度和汽车毛利率，核实新增销量能否弥补单车利润变化。" },
  { symbol: "QQQ", name: "纳指 100 ETF", group: "基金", peer: "SPY", watch: "对照科技、通信和重仓股，检查波动是否集中。持有人民币 QDII 时，还要核对同期汇率和基金净值日期。" },
  { symbol: "QQQM", name: "Invesco 纳指 100 ETF", group: "基金", peer: "QQQ", watch: "两只基金跟踪同一指数。短期差距可核查分红、折溢价和买卖价差，长期再看费用和跟踪误差。" },
  { symbol: "SOXX", name: "半导体 ETF", group: "基金", peer: "XLK", watch: "比较芯片设计、设备和代工企业的订单，核对库存周期与数据中心支出是否同向。" },
  { symbol: "SPY", name: "标普 500 ETF", group: "基金", peer: "IWM", watch: "比较大盘股与小盘股、上涨板块数量。若只有少数权重股走强，大盘上涨的覆盖面仍有限。" },
  { symbol: "IWM", name: "罗素 2000 ETF", group: "基金", peer: "SPY", watch: "小盘公司对融资环境较敏感。跟踪信用利差、贷款条件和盈利预期是否同步改善。" },
  { symbol: "XLK", name: "信息技术", group: "板块", peer: "SPY", watch: "拆看芯片和软件走势，再核对云厂商资本开支与实际利率，区分盈利预期和估值变化。" },
  { symbol: "XLC", name: "通信服务", group: "板块", peer: "SPY", watch: "核对大型平台的广告单价、用户时长与算力投入，检查板块涨跌是否集中在少数平台。" },
  { symbol: "XLY", name: "可选消费", group: "板块", peer: "SPY", watch: "关注零售销售、消费信贷和折扣力度。销量与利润率同向改善，更支持需求回暖的解释。" },
  { symbol: "XLP", name: "必需消费", group: "板块", peer: "SPY", watch: "结合销量、提价和原料成本。若大盘下跌时相对抗跌，也要考虑防御性配置需求。" },
  { symbol: "XLE", name: "能源", group: "板块", peer: "SPY", watch: "对照原油、天然气和炼化价差，再看库存及产量。上游与炼厂对油价的敏感度不同。" },
  { symbol: "XLF", name: "金融", group: "板块", peer: "SPY", watch: "关注收益率曲线、银行存款成本与贷款损失准备，核对息差收益能否覆盖信用损失。" },
  { symbol: "XLV", name: "医疗健康", group: "板块", peer: "SPY", watch: "分别核对药物审批、医保支付和保险赔付率，检查单一临床消息的影响范围。" },
  { symbol: "XLI", name: "工业", group: "板块", peer: "SPY", watch: "跟踪制造业新订单、积压订单和运输量，检查需求变化是否已传到收入指引。" },
  { symbol: "XLB", name: "原材料", group: "板块", peer: "SPY", watch: "对照工业金属、化工价差、库存和制造业订单，区分供给收缩与需求扩张。" },
  { symbol: "XLU", name: "公用事业", group: "板块", peer: "SPY", watch: "关注长期利率、电力负荷和监管核准电价，衡量融资成本与新增用电需求。" },
  { symbol: "XLRE", name: "房地产", group: "板块", peer: "SPY", watch: "跟踪长债收益率、到期债务再融资成本、出租率和租金增速，核对估值与现金流变化。" },
];

export interface Series {
  symbol: string;
  collectedAt: string;
  closes: Record<string, number>;
}
export interface Radar {
  checkedAt: string;
  series: Series[];
}
export type Period = 1 | 5 | 20;

// Wait for regular trading to finish, including a publication buffer in both DST regimes.
export function closedThrough(now: number) {
  return closedUsDay(now, 60);
}

function validDate(date: string, through: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= through && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().slice(0, 10) === date && ![0, 6].includes(new Date(date).getUTCDay());
}

export function parseHistory(payload: unknown, symbol: string, now: number): Series | null {
  const data = (payload as { data?: { symbol?: string; tradesTable?: { rows?: { date: string; close: string }[] } } })?.data;
  const rows = data?.tradesTable?.rows;
  if (data?.symbol !== symbol || !Array.isArray(rows)) return null;
  const closes: Record<string, number> = {};
  const through = closedThrough(now);
  for (const row of rows) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(row?.date);
    if (!match || typeof row.close !== "string" || !/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(row.close)) continue;
    const day = [match[3], match[1], match[2]].join("-");
    const price = Number(row.close.replace(/[$,]/g, ""));
    if (!validDate(day, through) || !Number.isFinite(price) || price <= 0) continue;
    if (day in closes && closes[day] !== price) return null;
    closes[day] = price;
  }
  if (!Object.keys(closes).length) return null;
  return { symbol, collectedAt: new Date(now).toISOString(), closes };
}

export function readRadar(value: unknown, now: number, instruments = universe, lastClose = closedThrough): Radar | null {
  const data = value as Radar;
  if (!Array.isArray(data?.series) || !(Date.parse(data.checkedAt) <= now + 60000)) return null;
  const through = lastClose(now);
  const symbols = new Set(instruments.map(item => item.symbol));
  const seen = new Set<string>();
  const series = data.series.filter(row => {
    if (!symbols.has(row?.symbol) || seen.has(row.symbol)
      || !(Date.parse(row.collectedAt) <= Date.parse(data.checkedAt)) || !row.closes) return false;
    const entries = Object.entries(row.closes);
    if (!entries.length || !entries.every(([day, price]) => validDate(day, through) && Number.isFinite(price) && price > 0)) return false;
    seen.add(row.symbol);
    return true;
  });
  return series.length ? { checkedAt: data.checkedAt, series } : null;
}

export function latestDate(row: Series) {
  return Object.keys(row.closes).sort().at(-1)!;
}

// Keep an older symbol available with its actual date. The ranking below excludes stale rows.
export function mergeRadar(sources: Series[], now: number): Radar {
  const newest = new Map<string, Series>();
  for (const row of sources) {
    const prior = newest.get(row.symbol);
    if (!prior || latestDate(row) > latestDate(prior) ||
        (latestDate(row) === latestDate(prior) && Date.parse(row.collectedAt) >= Date.parse(prior.collectedAt))) {
      const dates = Object.keys(row.closes).sort().slice(-21);
      newest.set(row.symbol, { ...row, closes: Object.fromEntries(dates.map(day => [day, row.closes[day]])) });
    }
  }
  return { checkedAt: new Date(now).toISOString(), series: Array.from(newest.values()) };
}

export function radarRows(snapshot: Radar, instruments = universe, reviewDate?: string) {
  const bySymbol = new Map(instruments.map(item => [item.symbol, item]));
  const series = snapshot.series.filter(row => bySymbol.has(row.symbol));
  const dates = Array.from(new Set(series.flatMap(row => Object.keys(row.closes))))
    .filter(day => !reviewDate || day <= reviewDate).sort().slice(-21);
  const date = dates.at(-1);
  if (reviewDate && date !== reviewDate) return { dates: [], rows: [] };
  const rows = series.flatMap(row => {
    const item = bySymbol.get(row.symbol);
    if (!item || !date || !row.closes[date]) return [];
    const close = row.closes[date];
    const prices = dates.map(day => row.closes[day]);
    function change(period: Period) {
      const base = prices.at(-period - 1);
      return base ? (close / base - 1) * 100 : null;
    }
    const recent = prices.slice(-20);
    const range = recent.length === 20 && recent.every(Number.isFinite)
      ? { low: Math.min(...recent), high: Math.max(...recent), mean: recent.reduce((a, b) => a + b, 0) / 20 } : null;
    return [{ ...item, close, prices, range, change, collectedAt: row.collectedAt }];
  });
  return { dates, rows };
}

export function sectorPerformance(rows: ReturnType<typeof radarRows>["rows"], period: Period) {
  const ranked = rows.flatMap(row => {
    const change = row.change(period);
    return row.group === "板块" && change !== null ? [{ ...row, performance: change }] : [];
  }).sort((a, b) => b.performance - a.performance);
  const up = ranked.filter(row => row.performance > 0).length;
  const down = ranked.filter(row => row.performance < 0).length;
  return { total: ranked.length, up, down, flat: ranked.length - up - down, first: ranked[0], last: ranked.at(-1) };
}
