import { useState } from "react";
import { ChevronDown, ExternalLink, Search } from "lucide-react";
import { closedThrough, latestDate, radarRows, readRadar, sectorPerformance, universe, type Group, type Instrument, type Period, type Radar } from "@/lib/market-radar";
import { benchmarks, chinaClosedThrough, chinaUniverse } from "@/lib/china-radar";
import { useMarketSnapshot } from "./useMarketSnapshot";
import { ChinaMovers } from "./ChinaMovers";
import "../market-radar.css";

type Row = ReturnType<typeof radarRows>["rows"][number];
const periods: Period[] = [1, 5, 20];
const groups: ("全部" | Group)[] = ["全部", "指数", "板块", "个股", "基金"];
const percent = (value: number | null | undefined) => value == null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const color = (value: number | null) => value ? value > 0 ? "up" : "down" : "";
const history = (row: Row) => row.url ?? `https://www.nasdaq.com/market-activity/${row.group === "个股" ? "stocks" : "etf"}/${row.symbol.toLowerCase()}/historical`;

function price(row: Instrument, value: number) {
  const domestic = /^(sh|sz|bj)\d{6}$/.test(row.symbol);
  const decimals = domestic && (row.group === "基金" || row.group === "板块") ? 3 : 2;
  const formatted = value.toLocaleString("zh-CN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  if (row.group === "指数") return formatted + " 点";
  return (domestic ? "¥" : "$") + formatted;
}

function Sparkline({ prices }: { prices: number[] }) {
  if (prices.length !== 21 || !prices.every(Number.isFinite)) return <span aria-hidden="true">—</span>;
  const low = Math.min(...prices), spread = Math.max(...prices) - low;
  const path = prices.map((price, index) => `${index * 5},${spread ? 26 - (price - low) / spread * 24 : 14}`).join(" ");
  return <svg viewBox="0 0 100 28" aria-hidden="true" className={color(prices[20] - prices[0])}>
    <polyline points={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>;
}

function Reading({ row, peer, period }: { row: Row; peer?: Row; period: Period }) {
  const change = row.change(period), benchmark = peer?.change(period);
  const difference = change !== null && benchmark != null ? change - benchmark : null;
  const week = row.change(5), month = row.change(20);
  const trend = week === null || month === null ? "近期数据不足，暂缓判断方向。"
    : week > 0 && month > 0 ? "近 5 日和 20 日均上涨，短期与较长周期方向一致。"
    : week < 0 && month < 0 ? "近 5 日和 20 日均下跌，两个周期都偏弱。"
    : week > 0 && month < 0 ? "近 5 日有所反弹，近 20 日仍有跌幅。"
    : week < 0 && month > 0 ? "近 5 日出现回撤，近 20 日仍有涨幅。"
    : "至少一个周期持平，方向尚不清晰。";
  return <div className="radar-reading">
    <div><h3>相对表现与可能因素</h3>
      <p>{difference === null || !peer ? `缺少与 ${row.peer} 同期可比的收盘数据。` :
        <>近 {period} 个交易日，{row.name} {percent(change)}，{peer.name}（{peer.symbol}）{percent(benchmark)}。
          {Math.abs(difference) < 0.005 ? "两者表现接近。" : `${row.name} ${difference > 0 ? "领先" : "落后"} ${Math.abs(difference).toFixed(2)} 个百分点。`}
          {change && benchmark ? Math.sign(change) === Math.sign(benchmark)
            ? "两者同向，可先核对共同的市场因素，再查各自消息。"
            : "两者方向相反，优先核查公司公告、持仓差异与分红等独立因素。" : null}</>}</p>
      <p>{row.watch}</p>
    </div>
    <div><h3>走势与后续观察</h3><p>{trend}
      {row.range && <> 近 20 个交易日的平均收盘值为 {price(row, row.range.mean)}，当前收盘与均值相差 {percent((row.close / row.range.mean - 1) * 100)}。</>}</p>
      {row.range && <p>若后续收盘持续高于近 20 日收盘高点 {price(row, row.range.high)}，走强的迹象会增加。若持续低于低点 {price(row, row.range.low)}，则关注下行压力。区间内可继续观察相对 {peer?.name || row.peer} 的表现。</p>}
      <div className="radar-links">
        <a href={"#watchlist/" + row.symbol}>关注 / 录入持仓 →</a>
        <a href={history(row)} target="_blank" rel="noreferrer">{row.symbol} 历史行情 <ExternalLink size={13} /></a>
        {peer && <a href={history(peer)} target="_blank" rel="noreferrer">{peer.symbol} 对照行情 <ExternalLink size={13} /></a>}
      </div>
      <small>采集于 {new Date(row.collectedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}（北京）</small>
    </div>
  </div>;
}

function Rankings({ snapshot, china }: { snapshot: Radar; china: boolean }) {
  const instruments = china ? chinaUniverse : universe;
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<(typeof groups)[number]>("全部");
  const [period, setPeriod] = useState<Period>(1);
  const [order, setOrder] = useState("幅度");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { dates, rows } = radarRows(snapshot, instruments);
  const date = dates.at(-1)!;
  const through = china ? chinaClosedThrough(Date.now()) : closedThrough(Date.now());
  const daysBehind = (Date.parse(through) - Date.parse(date)) / 86400000;
  const rank = (value: number) => order === "幅度" ? Math.abs(value) : order === "涨幅" ? value : -value;
  const keyword = query.trim().toLowerCase();
  const ranked = rows.filter(row => (group === "全部" || row.group === group) && row.change(period) !== null
    && (row.name + " " + row.symbol).toLowerCase().includes(keyword))
    .sort((a, b) => rank(b.change(period)!) - rank(a.change(period)!));
  const shown = all ? ranked : ranked.slice(0, 6);
  const sectors = sectorPerformance(rows, period);
  const missing = instruments.filter(item => !rows.some(row => row.symbol === item.symbol && row.change(period) !== null));
  const { first, last } = sectors;
  const reset = () => { setExpanded(null); setAll(false); };
  return <>
    <p className="radar-meta">{date} · {china ? "沪深市场收盘 · 人民币 / 指数点位" : "美国市场收盘 · 美元"} · 跟踪 {instruments.length} 项</p>
    {china && <div className="radar-indices">{benchmarks.map(code => {
      const row = rows.find(item => item.symbol === code);
      if (!row) return null;
      return <button key={code} onClick={() => { setGroup("指数"); setQuery(code); setPeriod(1); reset(); }}>
        <span>{row.name}</span><strong>{price(row, row.close)}</strong>
        <b className={color(row.change(1))}>{percent(row.change(1))}</b>
      </button>;
    })}</div>}
    {daysBehind >= 4 && <p className="warning-box" role="status">最近可核对的行情距今已有数日，以下为历史表现。</p>}
    {sectors.total > 0 && <div className="radar-breadth">
      <div>近 {period} 个交易日，{sectors.total} 只板块 ETF 中，
        <b className="up">{sectors.up} 只上涨</b>，{sectors.flat} 只持平，
        <b className="down">{sectors.down} 只下跌</b>。
        {last && first.performance > last.performance && <>表现最强的是{first.name}（{percent(first.performance)}），最弱的是{last.name}（{percent(last.performance)}）。</>}
      </div>
      <div className="radar-distribution" aria-hidden="true">
        <i style={{ flex: sectors.up }} /><i style={{ flex: sectors.flat }} /><i style={{ flex: sectors.down }} />
      </div>
    </div>}
    <label className="radar-search"><Search size={17} /><input type="search" value={query} aria-label="搜索观察标的"
      placeholder={china ? "搜索名称或代码，如沪深300、半导体、600519" : "搜索名称或代码，如英伟达、QQQ"}
      onChange={event => { setQuery(event.target.value); setGroup("全部"); reset(); }} /></label>
    <div className="radar-controls">
      <div className="segmented">{groups.filter(option => china || option !== "指数").map(option =>
        <button key={option} aria-pressed={option === group} className={option === group ? "active" : ""}
          onClick={() => { setGroup(option); setQuery(""); reset(); }}>{option}</button>)}</div>
      <label>按 <select aria-label="比较周期" value={period} onChange={event => { setPeriod(Number(event.target.value) as Period); reset(); }}>
        {periods.map(days => <option key={days} value={days}>近 {days} 日</option>)}</select>
        <select aria-label="排序方式" value={order} onChange={event => { setOrder(event.target.value); reset(); }}>
          <option value="幅度">涨跌幅绝对值</option><option value="涨幅">涨幅优先</option><option value="跌幅">跌幅优先</option>
        </select></label>
    </div>
    <div className="radar-line radar-head" aria-hidden="true"><span>标的 · 点击分析</span><span>收盘价</span><span>近 20 日走势</span>
      {periods.map(days => <span key={days} className={period === days ? "radar-selected" : ""}>{days} 日</span>)}<span /></div>
    {shown.map((row, index) => {
      const open = expanded === null ? index === 0 : expanded === row.symbol;
      return <article key={row.symbol}>
        <button className="radar-line" aria-expanded={open} onClick={() => setExpanded(open ? "" : row.symbol)}>
          <span><strong>{row.name}</strong><small>{row.symbol.toUpperCase()} · {row.group === "板块" ? "板块 ETF" : row.group === "基金" ? "ETF" : row.group}</small></span>
          <span>{price(row, row.close)}</span><span><Sparkline prices={row.prices} /></span>
          {periods.map(days => <span key={days} className={`${color(row.change(days))} ${period === days ? "radar-selected" : ""}`}>
            <span className="radar-mobile-period">{days} 日 </span>{percent(row.change(days))}</span>)}
          <ChevronDown size={16} className={open ? "rotated" : ""} />
        </button>
        {open && <Reading row={row} peer={rows.find(other => other.symbol === row.peer)} period={period} />}
      </article>;
    })}
    {!ranked.length && <p className="radar-meta">{keyword ? "当前观察名单中没有匹配且可比较的标的，请换个名称、代码或周期。" : "这个周期缺少同日可比的收盘价，可切换周期或分类。"}</p>}
    {ranked.length > 6 && <button className="text-button radar-more" onClick={() => setAll(!all)}>{all ? "收起列表" : `查看全部 ${ranked.length} 项`}</button>}
    <details><summary>范围、数据日期与计算方法{missing.length ? ` · ${missing.length} 项暂缺` : ""}</summary>
      <p>排名限于本页跟踪的 {instruments.length} 个代表性标的。板块用行业或主题 ETF 的场内价格观察。基金净值、ETF 市价和指数点位各自独立。</p>
      <p>数据取自{china ? "腾讯证券未复权日线" : "Nasdaq 历史收盘价"}。按本市场交易日对齐，涨跌幅为期末与期初收盘值的比值减一，未计分红再投资、汇率和费用，除权除息可能影响比较。走势图各自缩放。趋势条件仅供跟踪。</p>
      <p>本次比较从 {dates.at(-period - 1) || "起点待补"} 到 {date}。日期较早或缺少对应价格的标的暂缓排名。</p>
      {missing.length > 0 && <p>缺少可比数据的标的有 {missing.map(item => {
        const old = snapshot.series.find(row => row.symbol === item.symbol);
        return old ? `${item.symbol}（最近 ${latestDate(old)}）` : item.symbol;
      }).join("、")}。</p>}
    </details>
  </>;
}

type WatchState = { snapshot: Radar | null; error: boolean };

function CloseWatch({ china, snapshot, error }: WatchState & { china: boolean }) {
  return <>
    {error && <p className="warning-box" role="status">暂时无法读取行情。{snapshot ? "下方保留上次读取的数据，请核对交易日期。" : "稍后将自动重试。"}</p>}
    {snapshot ? <Rankings snapshot={snapshot} china={china} /> : !error && <p className="radar-meta">正在读取收盘行情…</p>}
  </>;
}

function USWatch() {
  const data = useMarketSnapshot("radar.json", readRadar);
  return <CloseWatch china={false} {...data} />;
}

export default function MarketRadar({ domestic }: { domestic: WatchState }) {
  const [market, setMarket] = useState<"china" | "movers" | "us">("china");
  return <section className="panel market-radar" aria-labelledby="radar-title">
    <h2 id="radar-title">指数、个股与板块观察</h2>
    <div className="radar-markets" role="group" aria-label="选择市场">
      <button aria-pressed={market === "china"} onClick={() => setMarket("china")}>A 股收盘</button>
      <button aria-pressed={market === "movers"} onClick={() => setMarket("movers")}>沪深京涨跌榜</button>
      <button aria-pressed={market === "us"} onClick={() => setMarket("us")}>美股收盘</button>
    </div>
    {market === "movers" ? <ChinaMovers /> : market === "us" ? <USWatch /> : <CloseWatch china {...domestic} />}
  </section>;
}
