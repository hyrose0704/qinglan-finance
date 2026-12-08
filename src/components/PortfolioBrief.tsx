import { lazy, Suspense, useMemo, useState } from "react";
import type { Profile } from "@/lib/finance";
import { ECB_URL, type FxHistory } from "@/lib/fx-history";
import { signedChange, type MorningEdition } from "@/lib/morning-brief";
import { ticker, trendText } from "@/lib/portfolio";
import { portfolioBrief } from "@/lib/portfolio-brief";
import { readSecurityNews, securityInsights, type SecurityNews } from "@/lib/security-news";
import { useMarketSnapshot } from "./useMarketSnapshot";
import type { Portfolio } from "./usePortfolio";
import "../portfolio-brief.css";

const MarketMethods = lazy(() => import("./MarketMethods"));

type Row = ReturnType<typeof portfolioBrief>["rows"][number];
const price = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 6 });
const quantity = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 10 });
const beijing = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const stamp = (iso: string) => beijing.format(new Date(iso));
const percent = (value: number | null) => value === null ? "待补" : signedChange(value);
const currency = (code: string) => new Intl.NumberFormat("zh-CN", { style: "currency", currency: code, signDisplay: "exceptZero" });
const yuan = currency("CNY"), usd = currency("USD");

function PriceReview({ row, date }: { row: Row; date: string }) {
  const { position, quote: q, peer } = row;
  const unit = position.kind === "index" ? "点" : position.currency === "USD" ? "美元" : "元";
  const label = position.kind === "fund" ? "单位净值" : "收盘";
  return <>
    <p>{date} {label} {q.price === null ? "待补，可能休市或尚未披露" : price.format(q.price) + " " + unit}
      {q.price === null && q.latest && "。本日之前最近的记录为 " + q.latest}
      {q.previous !== null ? <> · {q.previousDate || "来源参考价，日期待核对"} {price.format(q.previous)} {unit}</>
        : q.price !== null && " · 缺少可比前值"}
      {row.url && <> · <a href={row.url} target="_blank" rel="noreferrer">{row.provider} ↗</a></>}</p>
    <p>近 5 期 {percent(q.week)} · 近 20 期 {percent(q.month)}。{trendText(q.week, q.month)}</p>
    <p>{peer ? <>同期对照 <a href={peer.url} target="_blank" rel="noreferrer">{peer.name} ↗</a>
      {peer.change === null ? "，缺少起止日一致的记录。" : " " + percent(peer.change) + "。"}
      {peer.spread !== null && (Math.abs(peer.spread) < 0.005 ? "两者涨跌幅接近。" :
        "该标的" + (peer.spread > 0 ? "领先" : "落后") + Math.abs(peer.spread).toFixed(2) + " 个百分点。")}
      {peer.spread !== null && q.change !== null && peer.change !== null && q.change * peer.change > 0 &&
        "两者同向，市场或行业共同因素可能解释部分波动。再看差距能否持续，并核对个别公告和成分权重。"}
      {peer.spread !== null && q.change !== null && peer.change !== null && q.change * peer.change < 0 &&
        "两者方向相反，仅靠大盘或行业走势很难解释。优先核对个别公告、持仓差异和除权分红。"}
      {peer.overseas && "跨市场对照还需核对汇率、费用和估值时点。"}</> : "暂缺适合的同期参照标的。"}</p>
  </>;
}

function Impact({ row, date, fx }: { row: Row; date: string; fx: FxHistory | null }) {
  const { position, quote: q } = row;
  if (row.dedicated) return <p>019442 使用上方独立基金档案和本期净值，金额只计一次。</p>;
  if (!position.units) return <p>仅关注，未计入资金变化。</p>;
  const dollar = position.currency === "USD";
  const before = q.previousDate && fx?.rates[q.previousDate], after = fx?.rates[date];
  const rate = dollar ? after : 1;
  const onePercent = q.price !== null && rate ? position.units * q.price * rate * 0.01 : null;
  return <div className="pb-impact">
    <p>当前 {quantity.format(position.units)} {position.kind === "stock" ? "股" : "份"} · 原币变动 {q.local === null ? "待补行情" : (dollar ? usd : yuan).format(q.local)}
      {q.local !== null && !q.previousDate && "。按来源参考价估算，前值日期待核，暂未计入人民币小计。"}</p>
    {dollar && <p><a href={ECB_URL} target="_blank" rel="noreferrer">欧洲央行参考汇率 ↗</a> · 每美元折合人民币 {q.previousDate || "前值日待核"} {before ? price.format(before) : "待补"} → {date} {after ? price.format(after) : "待补"}。
      {row.cny === null ? "需要两日价格及对应汇率才能计入人民币变化。" : "两日市值分别折算后相减，已含汇率影响。"}</p>}
    {row.priceEffect !== null && row.fxEffect !== null && <p>按前值日汇率折算，价格变动贡献 {yuan.format(row.priceEffect)}。按期末美元市值计算，汇率变动另贡献 {yuan.format(row.fxEffect)}。</p>}
    {onePercent !== null && <p>按复盘日价格，假设持有数量和汇率不变，接下来每涨跌 1%，这笔持仓约增减 {onePercent.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 元。此处仅测算波动影响。</p>}
  </div>;
}

function Evidence({ row, edition, news }: { row: Row; edition: MorningEdition; news: SecurityNews | null }) {
  const result = securityInsights(row.item || row.position, edition, news);
  return <div className="pb-evidence">
    <h4>哪些消息可能有关</h4>
    <p>{result.summary}</p>
    {result.evidence.map(event => <article key={event.url}>
      <small>{event.scope} · {event.source} · {stamp(event.publishedAt)} 北京时间 · {event.timing}</small>
      <a href={event.url} target="_blank" rel="noreferrer">{event.title} ↗</a>
      <p>{event.analysis}</p>
    </article>)}
    {!result.evidence.some(event => event.scope.startsWith("政策")) && <small>本期样本未匹配到相关政策原文或政策报道。</small>}
    <p><b>接下来关注</b>　{result.watch}</p>
  </div>;
}

function Entry({ row, edition, news, fx, privacy, first }: {
  row: Row; edition: MorningEdition; news: SecurityNews | null; fx: FxHistory | null; privacy: boolean; first: boolean;
}) {
  const [open, setOpen] = useState(first);
  const { position, quote } = row;
  const impact = privacy ? "••••" : !row.dedicated && !position.units ? "仅关注" : row.cny === null ? "金额待补" : yuan.format(row.cny);
  return <details open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><span>{position.name} <small>{ticker(position.symbol)}</small></span>
      <strong className={quote.change ? quote.change > 0 ? "up" : "down" : ""}>{quote.change !== null && !quote.previousDate && "参考 "}{percent(quote.change)}</strong>
      <span><span className="pb-mobile-label">影响 </span>{impact}</span></summary>
    {open && <div className="pb-detail">
      <PriceReview row={row} date={edition.reviewDate} />
      {!privacy && <Impact row={row} date={edition.reviewDate} fx={fx} />}
      <Evidence row={row} edition={edition} news={news} />
      {row.item && !row.dedicated && <details><summary>用本期数据计算波动、回撤和后续情景</summary>
        <Suspense fallback={<p>正在载入公式…</p>}><MarketMethods item={row.item} day={edition.reviewDate} units={position.units} privacy={privacy} /></Suspense>
      </details>}
      <p><a href={"#research/" + position.symbol}>用最新行情做估值与趋势测算 →</a></p>
    </div>}
  </details>;
}

export function PortfolioBrief({ portfolio, profile, edition, privacy, loadingProfile }: {
  portfolio: Portfolio; profile: Profile; edition: MorningEdition; privacy: boolean; loadingProfile: boolean;
}) {
  const enabled = !loadingProfile && !!profile.positions?.length;
  const { snapshot, error } = useMarketSnapshot("security-news.json", readSecurityNews, enabled);
  const { items, directory, fx } = portfolio;
  const report = useMemo(() => enabled ? portfolioBrief(profile, edition, items, directory, fx) : null, [enabled, profile, edition, items, directory, fx]);
  if (loadingProfile) return null;
  return <section className="portfolio-brief" aria-label="自选复盘">
    <header><h3>自选复盘</h3><a href="#watchlist">{report ? "管理自选与持仓" : "搜索股票和基金"} →</a></header>
    {!report ? <p>添加关注后，每期晨报会逐项对照行情、公告和政策。填入股数或份额，还能估算资金变化。</p> : <>
      {!privacy ? <div className="pb-total">
        <span>{report.missing.length ? "可估算持仓小计" : "已录入持仓合计变动"}</span>
        <strong>{report.amount === null ? "暂无可比金额" : yuan.format(report.amount)}</strong>
        {!!report.missing.length && <small>尚未计入 {report.missing.join("、")}。请核对数量、价格日期或汇率。</small>}
      </div> : <p>已隐藏持仓数量及资金影响。</p>}
      <p>按当前持仓回看 {edition.reviewDate}，合并上方黄金、019442 和自选持仓。各项分别对比其上一可核对日期，起始日可能不同。仅关注的标的不计金额。</p>
      <small>5 期和 20 期按各自收盘或净值记录回看。同期对照仅供参考，基金正式基准见合同。历史行情可能事后补齐。交易、分红、拆并份额和额外费用请核对实际流水。</small>
      <div className="pb-columns" aria-hidden="true"><span>展开看原因与后续观察</span><span>涨跌幅</span><span>资金变化</span></div>
      {report.rows.map((row, i) => <Entry key={row.position.symbol} row={row} edition={edition} news={snapshot} fx={fx} privacy={privacy} first={i === 0} />)}
      <footer>
        <small>新闻按代码、名称和主题匹配，限本期截止时间前发布的公开样本。关联和历史走势不能确认原因或预测收益，政策以正式文件为准。</small>
        <small>{snapshot ? "补充消息最近采集于 " + stamp(snapshot.checkedAt) + "（北京）。" : error ? "补充消息暂不可用，仅核对本期晨报。" : "正在读取补充消息。"}
          {error && snapshot && "本次刷新失败，沿用上次数据。"}
          {!!snapshot?.unavailable.length && "未完整采集 " + snapshot.unavailable.join("、") + "。"}</small>
      </footer>
    </>}
  </section>;
}
