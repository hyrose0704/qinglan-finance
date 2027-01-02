import { briefHoldingsImpact } from "./brief-holdings.ts";
import { FUND_DISCLOSURE_URL, isCalendarDay } from "./brief-prices.ts";
import type { Profile } from "./finance.ts";
import { ECB_URL, type FxHistory } from "./fx-history.ts";
import { peakDrawdown } from "./market-methods.ts";
import { signedChange, type BriefMovement, type MorningEdition } from "./morning-brief.ts";
import { returnContributions, reviewSecurity, ticker, type Security } from "./portfolio.ts";
import { portfolioBrief } from "./portfolio-brief.ts";

type Source = { title: string; url: string };
export interface Insight {
  asset?: "gold" | "nasdaq";
  symbol?: string;
  title: string;
  observation: string;
  reason: string;
  watch: string;
  lessonId: string;
  practiceLessonId?: string;
  private: boolean;
  sources: Source[];
}

type Holding = ReturnType<typeof briefHoldingsImpact>["rows"][number];
type PositionRow = ReturnType<typeof portfolioBrief>["rows"][number];
type Exposure = { name: string; value: number; amount: number | null; start: string | null };
const fxSource = { title: "欧洲央行参考汇率", url: ECB_URL };
const gramsPerOunce = 31.1034768;

function number(value: number) {
  const [whole, cents] = Math.abs(value).toFixed(2).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + cents;
}

function signed(value: number) {
  const sign = Math.abs(value) < 0.005 ? "" : value > 0 ? "+" : "−";
  return sign + number(value);
}

function quoteSources(...moves: (BriefMovement | undefined)[]): Source[] {
  return moves.filter((m): m is BriefMovement => !!m?.url).map(m => ({ title: m.name, url: m.url }));
}

function pair(move: BriefMovement | undefined, day: string, unit: string) {
  if (!move || move.comparisonNote || move.unit !== unit || move.date !== day || !isCalendarDay(day) ||
      !isCalendarDay(move.previousDate) || move.previousDate >= day ||
      !move.previousValue || move.previousValue <= 0 || !move.value || move.value <= 0) return null;
  return { start: move.previousDate, before: move.previousValue, after: move.value };
}

// Reprice in dollars first. Converting the final dollar value assigns the interaction to FX once.
function conversion(prices: NonNullable<ReturnType<typeof pair>>, day: string, fx: FxHistory | null) {
  const before = fx?.rates[prices.start], after = fx?.rates[day];
  if (!before || !after) return null;
  const price = (prices.after - prices.before) * before;
  const currency = prices.after * (after - before);
  return { price, currency, startValue: prices.before * before, endValue: prices.after * after,
    rates: `${before.toFixed(4)} → ${after.toFixed(4)}` };
}

function goldInsights(edition: MorningEdition, fx: FxHistory | null, holding: Holding): Insight[] {
  const day = edition.reviewDate;
  const domestic = edition.movements.find(m => m.id === "domestic");
  const world = edition.movements.find(m => m.id === "gold");
  const local = pair(domestic, day, "元/克"), usd = pair(world, day, "美元/盎司");
  const converted = usd && conversion(usd, day, fx);
  const futures = world?.name.includes("期货");
  const card: Insight = {
    asset: "gold", title: "国内金价怎样传到每一克", private: false, lessonId: "gold-premium",
    observation: local ? `${local.start} 至 ${day}，Au99.99 每克变动 ${signed(local.after - local.before)} 元。`
      : `${day} 的 Au99.99 暂缺可比收盘价。`,
    reason: !local || !usd ? "拆解需要国内克价和国际美元金价各自的两次收盘。"
      : usd.start !== local.start ? `国际金价从 ${usd.start} 起算，两地比较窗口不同。`
      : "等待两个日期的美元兑人民币参考汇率，才能把国际价格换算成元/克。",
    watch: "用同一时刻的国际现货和汇率重算。若差额明显缩小，优先检查收盘时差。若仍持续扩大，再查境内库存和交割需求。",
    sources: quoteSources(domestic, world),
  };
  if (!local || !usd || usd.start !== local.start || !converted) return [card];
  const price = converted.price / gramsPerOunce, currency = converted.currency / gramsPerOunce;
  const residual = local.after - local.before - price - currency;
  card.sources.push(fxSource);
  card.reason = `按每盎司 ${gramsPerOunce} 克折算，先变动${futures ? "国际期货" : "国际现货"}价格，贡献 ${signed(price)} 元/克。再变动汇率（${converted.rates}），贡献 ${signed(currency)} 元/克。剩余 ${signed(residual)} 元/克混合了收盘时差、境内外价差${futures ? "和期货基差、换月影响" : "等因素"}。`;
  if (!holding.quantity || holding.amount === null) return [card];
  const grams = holding.quantity;
  return [card, {
    sources: card.sources, title: "我的黄金 · 克价变化折算", private: true, lessonId: "gold-premium",
    observation: `按当前 ${grams} 克回看 ${local.start} 至 ${day}，参考市值变动 ${signed(holding.amount)} 元。`,
    reason: `按国际价格先变、汇率后变的顺序，国际金价对应 ${signed(price * grams)} 元，汇率对应 ${signed(currency * grams)} 元，其余价差变化对应 ${signed(residual * grams)} 元。三项合计已包含在黄金变动中。`,
    watch: `若美元金价与境内外每克差额固定，每美元可兑换的人民币再减少 1%，按期末国际价格折算，这笔持仓约减少 ${number(grams * converted.endValue * 0.01 / gramsPerOunce)} 元。另核对实际回购价，每克点差 1 元对应 ${number(grams)} 元。`,
  }];
}

function fundInsights(edition: MorningEdition, fx: FxHistory | null, holding: Holding): Insight[] {
  const day = edition.reviewDate;
  const index = edition.movements.find(m => m.id === "nasdaq");
  const fund = edition.movements.find(m => m.id === "fund");
  const benchmark = pair(index, day, "点"), nav = pair(fund, day, "元/份");
  const converted = benchmark && conversion(benchmark, day, fx);
  const card: Insight = {
    asset: "nasdaq", title: "把纳指 100 折成人民币再看基金", private: false, lessonId: "tracking-difference",
    observation: benchmark ? `${benchmark.start} 至 ${day}，以美元计价的纳指 100 涨跌 ${signedChange((benchmark.after / benchmark.before - 1) * 100)}。`
      : `${day} 的纳指 100 暂缺可比点位。`,
    reason: benchmark ? "还需两个日期的美元兑人民币参考汇率，才能计算未对冲的人民币指数变化。" : "先核对美股交易日及前次收盘。",
    watch: "对照基金合同的基准、估值汇率和对应海外时段。若对齐后仍持续落后，再查现金仓位、费用和分红处理。一次偏离只能描述当期差额。",
    sources: quoteSources(index, fund),
  };
  if (!benchmark || !converted) return [card];
  const price = converted.price / converted.startValue, currency = converted.currency / converted.startValue;
  const reference = price + currency;
  const breakEvenFx = benchmark.before / benchmark.after - 1;
  card.watch = `以这段指数涨跌为例，若同期每美元可兑换的人民币变动 ${signedChange(breakEvenFx * 100)}，两项复合后的人民币参考收益恰好为零。` + card.watch;
  card.sources.push(fxSource);
  card.reason = `假设全额跟随价格指数且货币敞口未对冲，汇率变动（${converted.rates}）按期末美元价值折算贡献 ${signed(currency * 100)} 个百分点，人民币参考涨跌 ${signedChange(reference * 100)}。`;
  if (!nav || nav.start !== benchmark.start) {
    card.reason += nav ? `019442 从 ${nav.start} 起算，须先对齐日期。` : "019442 仍待可比净值。基金金额按公布净值计算。";
    return [card];
  }
  const actual = nav.after / nav.before - 1;
  card.reason += `019442 净值变动 ${signedChange(actual * 100)}，相对上述参考值差 ${signed((actual - reference) * 100)} 个百分点。`;
  if (!holding.quantity || holding.amount === null) return [card];
  const startValue = holding.quantity * nav.before;
  return [card, {
    sources: card.sources, title: "我的 019442 · 净值变化拆解", private: true, lessonId: "qdii",
    observation: `按当前份额回看 ${nav.start} 至 ${day}，期初参考市值 ${number(startValue)} 元，净值变化对应 ${signed(holding.amount)} 元。`,
    reason: `若期初市值全额跟随未对冲的纳指 100，指数和汇率分别对应 ${signed(startValue * price)} 元、${signed(startValue * currency)} 元。实际净值变动减去这两项为 ${signed(holding.amount - startValue * reference)} 元。这三项共同解释上面的金额。`,
    watch: `若从期末起继续持有，假设全部敞口跟随指数且未对冲，指数再跌 1%、每美元可兑换的人民币再减少 1%，两项复合为 −1.99%，对应约减少 ${number(holding.quantity * nav.after * 0.0199)} 元。核对管理人估值汇率、持仓、费用与分红后再判断差额来源。`,
  }];
}

const propertyETF = "sh512200";

function housingMarket(day: string, directory: Map<string, Security>): Insight[] {
  const fund = directory.get(propertyETF), index = directory.get("sh000300");
  if (!fund || fund.kind !== "etf" || fund.currency !== "CNY" || !isCalendarDay(day)) return [];
  const quote = reviewSecurity(fund, day, 0, null);
  const sources = [
    { title: "房地产 ETF 行情", url: fund.sources?.[day]?.url || fund.url },
    { title: "上交所 · 基金资料", url: "https://www.sse.com.cn/assortment/fund/list/etfinfo/basic/index.shtml?FUNDID=512200" },
  ];
  let observation = `${day} 缺少房地产 ETF（512200）当日或前一交易日收盘数据，暂不比较。休市日不沿用前次涨跌。`;
  if (isCalendarDay(quote.previousDate) && quote.change !== null) {
    observation = `${quote.previousDate} 至 ${day}，房地产 ETF（512200）场内价格${signedChange(quote.change)}。`;
    const ref = index?.kind === "index" && index.currency === "CNY" ? reviewSecurity(index, day, 0, null) : null;
    if (index && ref && ref.previousDate === quote.previousDate && ref.change !== null) {
      observation += `同期沪深 300 ${signedChange(ref.change)}，两者涨跌幅相差 ${signed(quote.change - ref.change)} 个百分点（ETF 减指数）。`;
      sources.push({ title: "沪深 300 行情", url: index.sources?.[day]?.url || index.url });
    } else observation += "沪深 300 缺少同一起止日的价格，暂不计算差距。";
  }
  return [{
    title: "地产股和住宅价格，分别看什么？", private: false, lessonId: "housing-price-index", practiceLessonId: "housing-yield",
    observation, sources,
    reason: "这只 ETF 持有上市公司股票。房企融资成本、销售回款预期和基金折溢价都会影响交易价格，不能用它推算自家住房的涨跌。",
    watch: "行情按复盘日回看，可能包含 9 点后补录的收盘价。查房价时，分开看同城新房和二手房月度指数，再查同小区的签约租金与空置期。",
  }];
}

// For stocks without a tracked industry peer, the CSI 300 is a broad-market comparison.
function comparablePeer(row: PositionRow, day: string, directory: Map<string, Security>) {
  if (row.peer?.spread != null) return row.peer;
  if (row.position.kind !== "stock" || row.position.currency !== "CNY" || !row.quote.previousDate) return null;
  const index = directory.get("sh000300");
  if (!index || index.currency !== "CNY") return null;
  const review = reviewSecurity(index, day, 0, null);
  if (review.previousDate !== row.quote.previousDate || review.change === null || row.quote.change === null) return null;
  return { name: index.name, url: index.sources?.[day]?.url || index.url, change: review.change, spread: row.quote.change - review.change };
}

function positionInsight(row: PositionRow, day: string, directory: Map<string, Security>): Insight {
  const { position, quote } = row;
  const usd = position.currency === "USD", stock = position.kind === "stock", etf = position.kind === "etf";
  const card: Insight = {
    title: `${position.name} · ${ticker(position.symbol)}`, private: true, symbol: position.symbol,
    lessonId: stock ? "earnings-expectations" : etf ? "etf-premium" : "benchmark-map",
    observation: `${day} 暂缺起止日期可核对的价格。`,
    reason: "先确认交易或净值披露日期，再核对分红、拆股和份额调整。",
    watch: stock ? "比对公告时间、业绩指引和同行走势。若同行同步且盈利预期稳定，单家公司业绩变化的解释就较弱。"
      : etf ? "用同一时刻的成交价除以每份参考净值再减一。若溢价收窄，市价可能落后于净值。跨境 ETF 还要核对海外开市时间。"
      : "查合同基准、最新持仓与复权净值。若换用相同币种和分红口径后差距缩小，先修正比较方法。",
    sources: row.url ? [{ title: row.provider || position.name, url: row.url }] : [],
  };
  if (position.symbol === propertyETF || row.item?.peer === propertyETF) {
    card.watch += "房地产 ETF 反映一篮子股票的交易价格。核对房企项目所在城市的签约销售和回款，别把住宅均价涨幅直接套到持仓上。";
  }
  if (!quote.previousDate || quote.change === null || quote.previous === null || quote.local === null) return card;
  card.observation = `${quote.previousDate} 至 ${day}，原币涨跌 ${signedChange(quote.change)}。按当前数量回看，` +
    (row.cny !== null ? `参考市值变动 ${signed(row.cny)} 元。` : `原币变动 ${signed(quote.local)} 美元，人民币金额待补。`);
  const reasons: string[] = [];
  if (usd) {
    card.lessonId = "fx-attribution";
    card.sources.push(fxSource);
    if (row.priceEffect !== null && row.fxEffect !== null) {
      reasons.push(`按期初汇率折算，价格贡献 ${signed(row.priceEffect)} 元。按期末美元市值折算，汇率贡献 ${signed(row.fxEffect)} 元。`);
      if (row.priceEffect * row.fxEffect < 0) {
        reasons.push(Math.abs(row.fxEffect) > Math.abs(row.priceEffect) ? "汇率反转了人民币计价的盈亏方向。" : "汇率抵消了部分或全部价格变化。");
      }
    } else reasons.push("等待起止两日的汇率，才能判断汇率放大还是抵消了美元价格变化。");
  }
  const peer = comparablePeer(row, day, directory);
  if (peer?.change != null && peer.spread != null) {
    const matching = position.units * quote.previous * peer.change / 100;
    const unit = usd ? "美元" : "元";
    const peerName = row.item?.peer === propertyETF && row.peer === peer ? "房地产 ETF（512200）" : peer.name;
    if (peer.url) card.sources.push({ title: peerName, url: peer.url });
    if (!usd && stock) card.lessonId = "return-attribution";
    reasons.push(`若同期跟随${peerName}（${signedChange(peer.change)}），原币变动应为 ${signed(matching)} ${unit}。实际变动减去对照为 ${signed(quote.local - matching)} ${unit}，包含行业或持仓差异等因素。`);
  }
  if (!reasons.length) {
    reasons.push(quote.week !== null ? `近 5 期累计 ${signedChange(quote.week)}。将当天表现和此前四期分开，检查单日波动是否改变短期方向。`
      : "同币种、同起止日的对照行情待补，目前难以区分共同波动与个别事件。");
  }
  card.reason = reasons.join("");
  return card;
}

function fundDrawdown(edition: MorningEdition, editions: readonly MorningEdition[], holding: Holding, demo: boolean): Insight {
  const cutoff = Date.parse(edition.cutoff);
  const navs = new Map<string, BriefMovement>();
  for (const issue of editions) {
    if (issue.date > edition.date || issue.reviewDate > edition.reviewDate) continue;
    const move = issue.movements.find(row => row.id === "fund" && row.unit === "元/份");
    if (move?.date !== issue.reviewDate || !move?.value || move.value <= 0 || !isCalendarDay(move.date)) continue;
    if (Date.parse(move.collectedAt || "") <= cutoff) navs.set(move.date, move);
  }
  const card: Insight = {
    title: "万家纳指100 C（019442）· 从净值读回撤", lessonId: "peak-drawdown", private: false,
    observation: "截至本期 09:00，存档中连续可比的人民币单位净值不足三个，暂缓计算区间回撤。",
    reason: "先找前期高点，再找其后低点。单日涨跌只能描述相邻两次净值的变化。",
    watch: "核对后续净值披露日。遇到分红、折算或净值更正，先核实比较口径。",
    sources: [{ title: "万家基金 · 基金披露", url: FUND_DISCLOSURE_URL }],
  };
  const lastDay = [...navs.keys()].sort().at(-1);
  if (!lastDay) return card;
  const points = [{ date: lastDay, price: navs.get(lastDay)!.value! }];
  const sources = new Map<string, Source>();
  let date = lastDay;
  // Follow dated comparison edges. A missing disclosure or conflicting NAV
  // ends the chain, even when the archive contains older observations.
  while (navs.has(date)) {
    const move = navs.get(date)!;
    const prices = pair(move, date, "元/份");
    if (!prices) break;
    const previous = navs.get(prices.start);
    if (previous && previous.value !== prices.before) break;
    points.push({ date: prices.start, price: prices.before });
    sources.set(move.url, { title: move.source, url: move.url });
    date = prices.start;
  }
  if (points.length < 3) return card;
  points.reverse();
  const { peak, trough, worst, current } = peakDrawdown(points)!;
  card.sources = [...sources.values()];
  card.observation = `${points[0].date} 至 ${lastDay}，存档可连续对照 ${points.length} 个净值日，区间最大回撤为 ${(worst * 100).toFixed(2)}%。` +
    (lastDay < edition.reviewDate ? `截至本期 09:00，可核实的净值窗口止于 ${lastDay}。` : "");
  card.reason = worst === 0 ? "这段记录中的单位净值逐期持平或上升。" :
    `${peak.date} 每份 ${peak.price.toFixed(4)} 元，到 ${trough.date} 降至 ${trough.price.toFixed(4)} 元。从谷底回到该高点需要上涨 ${((peak.price / trough.price - 1) * 100).toFixed(2)}%。`;
  card.reason += `末次净值距窗口内高点的跌幅为 ${(current * 100).toFixed(2)}%。`;
  if (holding.quantity && worst > 0) {
    card.private = true;
    card.reason += `假设全程持有${demo ? "演示档案的" : "当前填写的"} ${holding.quantity} 份，峰谷间参考市值减少 ${number((peak.price - trough.price) * holding.quantity)} 元。实际盈亏还要核对交易流水、分红和费用。`;
  }
  card.watch = "本次按单位净值比较。若期间有分红或份额折算，须先核对公告再判断实际回报。换一个起始日重算，检查早先的高点是否改变结论。";
  return card;
}

function contributionCards(day: string, exposures: Exposure[], unpriced: number) {
  if (!isCalendarDay(day)) return [];
  const groups = new Map<string, { name: string; opening: number; amount: number }[]>();
  for (const { name, start, value, amount } of exposures) {
    if (amount === null || !isCalendarDay(start) || start >= day) continue;
    const group = groups.get(start) || [];
    group.push({ name, opening: value - amount, amount });
    groups.set(start, group);
  }
  const cards: Insight[] = [];
  for (const [start, group] of groups) {
    const result = returnContributions(group);
    if (!result) continue;
    const ranked = result.items.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    const excluded = exposures.length + unpriced - group.length;
    const lines = ranked.slice(0, 3).map(item =>
      `${item.name}期初占 ${number(item.weight * 100)}%，人民币涨跌 ${signedChange(item.change * 100)}，贡献 ${signed(item.contribution * 100)} 个百分点（${signed(item.amount)} 元）。`);
    if (ranked.length > 3) {
      const rest = ranked.slice(3).reduce((sum, item) => sum + item.contribution, 0);
      lines.push(`其余 ${ranked.length - 3} 项合计贡献 ${signed(rest * 100)} 个百分点。`);
    }
    cards.push({
      title: `持仓涨跌贡献 · ${start} 至 ${day}`, private: true, lessonId: "return-contribution", sources: [],
      observation: `按当前数量回看，同期可比的 ${group.length} 项期初共 ${number(result.opening)} 元，合计变动 ${signed(result.amount)} 元（${signedChange(result.change * 100)}）。现金另计。`
        + (excluded ? `另有 ${excluded} 项日期不同或缺少可比行情、汇率，未计入本组。` : ""),
      reason: lines.join(""),
      watch: "用每项变动金额除以本组期初总额复算，分项四舍五入后相加可能有尾差。数据可能含北京时间 09:00 后补录的行情。跨市场收盘时刻有差异，如有交易、分红或拆股，请按流水调整后重算。",
    });
  }
  return cards;
}

function concentration(profile: Profile, day: string, exposures: Exposure[], unpriced: number, hasPair: boolean): Insight {
  const total = exposures.reduce((sum, item) => sum + item.value, 0);
  const largest = exposures.reduce((a, b) => a.value >= b.value ? a : b);
  const shock = total * 0.05;
  const hasBudget = profile.mode === "demo" || (profile.filledFields
    ? profile.filledFields.includes("maxLoss") : profile.maxLoss > 0);
  let budget = "";
  if (hasBudget) {
    const gap = profile.maxLoss - shock;
    budget = `与档案中的可承受亏损 ${number(profile.maxLoss)} 元相比，` +
      (gap < 0 ? `该情景超出 ${number(-gap)} 元。` : `该情景下还剩 ${number(gap)} 元预算。`);
  }
  const measured = exposures.filter(item => item.amount !== null);
  const driver = measured.sort((a, b) => Math.abs(b.amount!) - Math.abs(a.amount!))[0];
  const impact = driver && driver.amount && measured.every(item => item.start === driver.start)
    ? `从 ${driver.start} 起，${measured.length} 项可算变动中，绝对金额最大的是${driver.name}（约 ${signed(driver.amount)} 元）。` : "";
  const gap = exposures.length + unpriced >= 2 && !hasPair
    ? "起止日相同且价格与汇率齐全的持仓不足两项，暂缓比较涨跌贡献。" : "";
  return {
    title: "组合集中度与亏损预算", private: true, lessonId: "portfolio-stress", sources: [],
    observation: `${day} 按当前数量可估值的 ${exposures.length} 项合计 ${number(total)} 元，现金另计。` +
      (unpriced ? `另有 ${unpriced} 项缺价格或汇率，权重仅按已估值部分计算。` : "") +
      `${largest.name}占其中 ${number(largest.value / total * 100)}%。${impact}${gap}`,
    reason: `压力测试假设数量和汇率固定，各项同时下跌 5%，合计约减少 ${number(shock)} 元，其中${largest.name}约减少 ${number(largest.value * 0.05)} 元。${budget}`,
    watch: "核对基金前十大持仓与直接持股的重合度。若多只产品依赖同一行业，按底层公司合并后，集中度可能更高。实际跌幅可超过测试假设。",
  };
}

export function briefInsights(profile: Profile, edition: MorningEdition, items: Map<string, Security>,
  directory: Map<string, Security>, fx: FxHistory | null, editions: readonly MorningEdition[] = []): Insight[] {
  const day = edition.reviewDate;
  const fixed = briefHoldingsImpact(profile, edition).rows;
  const [gold, ...personalGold] = goldInsights(edition, fx, fixed.find(row => row.id === "domestic")!);
  const fundHolding = fixed.find(row => row.id === "fund")!;
  const [fund, ...personalFund] = fundInsights(edition, fx, fundHolding);
  const held = portfolioBrief(profile, edition, items, directory, fx).rows
    .filter(row => !row.dedicated && row.position.units > 0)
    .sort((a, b) => (b.cny === null ? -1 : Math.abs(b.cny)) - (a.cny === null ? -1 : Math.abs(a.cny)));
  const exposures: Exposure[] = [];
  let unpriced = 0;
  for (const row of fixed) {
    if (!row.quantity) continue;
    const unit = row.id === "domestic" ? "元/克" : "元/份";
    const price = edition.movements.find(m => m.id === row.id && m.date === day && m.unit === unit)?.value;
    if (price && price > 0) exposures.push({ name: row.name, value: row.quantity * price, amount: row.amount, start: row.previousDate });
    else unpriced++;
  }
  for (const row of held) {
    const rate = row.position.currency === "USD" ? fx?.rates[day] : 1;
    const price = row.quote.price;
    if (row.item?.currency === row.position.currency && rate && price && price > 0) {
      exposures.push({ name: row.position.name, value: row.position.units * price * rate, amount: row.cny, start: row.quote.previousDate ?? null });
    } else unpriced++;
  }
  const contributions = contributionCards(day, exposures, unpriced);
  return [
    ...(exposures.length ? [concentration(profile, day, exposures, unpriced, contributions.length > 0)] : []),
    ...personalGold, ...personalFund,
    ...held.map(row => positionInsight(row, day, directory)),
    ...contributions,
    gold, fund,
    ...(editions.length ? [fundDrawdown(edition, editions, fundHolding, profile.mode === "demo")] : []),
    ...housingMarket(day, directory),
  ];
}
