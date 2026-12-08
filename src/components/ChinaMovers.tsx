import { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { CHINA_MOVERS_URL, chinaMoverUrl, readChinaMovers, type ChinaMover } from "@/lib/china-movers";
import { beijingDay } from "@/lib/domestic-gold";
import { useMarketSnapshot } from "./useMarketSnapshot";

const signed = (value: number) => (value > 0 ? "+" : "") + value.toFixed(2) + "%";
const amount = (yuan: number) => yuan >= 1e8 ? (yuan / 1e8).toFixed(2) + " 亿" : (yuan / 1e4).toFixed(1) + " 万";
const newListing = (name: string) => /^[NC]/i.test(name);
const riskFlag = (name: string) => /^(?:S?\*?ST|退市)|退$/i.test(name);

function Movement({ row }: { row: ChinaMover }) {
  const spread = row.high - row.low;
  const amplitude = spread / row.previous * 100;
  const position = spread > 0 ? (row.price - row.low) / spread : null;
  const code = row.symbol.slice(2);
  const exchange = row.symbol.startsWith("bj") ? "北交所" : row.symbol.startsWith("sh") ? "上交所" : "深交所";
  const news = "https://www.cninfo.com.cn/new/fulltextSearch?keyWord=" + code;
  return <div className="radar-reading">
    <div>
      <h3>这次波动有多大</h3>
      <p>{exchange} · {row.time} 报价。相对行情基准价 ¥{row.previous.toFixed(2)}，每股{row.change > 0 ? "上涨" : "下跌"} ¥{Math.abs(row.price - row.previous).toFixed(2)}。</p>
      <p>日内最低 ¥{row.low.toFixed(2)}，最高 ¥{row.high.toFixed(2)}，振幅 {amplitude.toFixed(2)}%。
        {position === null ? "目前记录的成交集中在同一价位，需留意后续成交能否持续。"
          : position >= 0.8 ? "报价处在日内区间上沿，关注后续能否守住高位。"
          : position <= 0.2 ? "报价处在日内区间下沿，关注后续能否离开低位。"
          : "报价处在日内区间中部，可继续观察向上或向下突破时的成交变化。"}</p>
    </div>
    <div>
      <h3>可能因素与下一步核对</h3>
      <p>{newListing(row.name) ? "名称带有新股标识。上市初期的定价和交易规则会放大波动，首日涨跌可能以发行价为基准。可对照发行估值、可流通股数与同行估值。"
        : riskFlag(row.name) ? "名称带有风险警示或退市相关标识。优先核对交易所公告、最新审计意见和风险事项进展。"
        : "先核对涨跌发生前的业绩预告、重大合同或监管公告，再看同行是否同步。若同行走势分化，需进一步核查公司自身消息和除权除息安排。"}</p>
      <p>成交额 {amount(row.amount)}元。{row.turnover === null ? "换手率待核实。" : <>换手率 {row.turnover.toFixed(2)}%。可对照近期换手率，观察成交活跃程度能否延续。</>}
        涨跌榜只提供行情线索，具体原因需结合公告时间核实。</p>
      <div className="radar-links">
        <a href={"#watchlist/" + row.symbol}>关注 / 录入持仓 →</a>
        <a href={chinaMoverUrl(row.symbol)} target="_blank" rel="noreferrer">新浪行情 <ExternalLink size={13} /></a>
        <a href={news} target="_blank" rel="noreferrer">查公司公告 <ExternalLink size={13} /></a>
      </div>
    </div>
  </div>;
}

export function ChinaMovers() {
  const { snapshot, error } = useMarketSnapshot("china-movers.json", readChinaMovers);
  const [side, setSide] = useState<"gainers" | "losers">("gainers");
  const [ordinary, setOrdinary] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!snapshot) return <p className="radar-meta" role="status">{error ? "涨跌榜暂时无法读取，稍后自动重试。" : "正在读取沪深京涨跌榜…"}</p>;
  const rows = snapshot[side].map((row, i) => ({ ...row, rank: i + 1 }))
    .filter(row => !ordinary || !(newListing(row.name) || riskFlag(row.name)));
  const old = snapshot.date < beijingDay(Date.now()) || snapshot.phase === "intraday" &&
    Date.now() - Date.parse(snapshot.date + "T" + snapshot.time + "+08:00") > 3600000;
  return <>
    <p className="radar-meta">{snapshot.date} · {snapshot.phase === "intraday" ? "盘中快照" : "收盘快照"} · 榜内最新报价 {snapshot.time}（北京）</p>
    {(error || old) && <p className="warning-box" role="status">正在展示上次核验的榜单，请留意报价日期和时间。</p>}
    <p className="radar-breadth">新浪沪深京 A 股{snapshot.total ? `股票池共 ${snapshot.total.toLocaleString("zh-CN")} 只，` : "榜单"}
      已核验涨幅前 {snapshot.gainers.length} 名、跌幅前 {snapshot.losers.length} 名。点击个股查看振幅、换手和公告线索。</p>
    <div className="radar-controls">
      <div className="segmented">{(["gainers", "losers"] as const).map(key =>
        <button key={key} aria-pressed={side === key} className={side === key ? "active" : ""}
          onClick={() => { setSide(key); setExpanded(null); }}>{key === "gainers" ? "涨幅榜" : "跌幅榜"}</button>)}</div>
      <label><input type="checkbox" checked={ordinary} onChange={event => { setOrdinary(event.target.checked); setExpanded(null); }} />隐藏带新股或风险标识的股票</label>
    </div>
    <div className="mover-line mover-head"><span>排名与股票</span><span>价格</span><span>涨跌幅</span><span>成交额</span><span>换手率</span></div>
    {rows.map((row, index) => {
      const open = expanded === null ? index === 0 : expanded === row.symbol;
      return <article key={row.symbol}>
        <button className="mover-line" aria-expanded={open} onClick={() => setExpanded(open ? "" : row.symbol)}>
          <span><strong>{row.rank}. {row.name}</strong><small>{row.symbol.toUpperCase()}</small></span>
          <span>¥{row.price.toFixed(2)}</span>
          <b className={row.change > 0 ? "up" : "down"}>{signed(row.change)}</b>
          <span>{amount(row.amount)}</span><span>{row.turnover === null ? "—" : row.turnover.toFixed(2) + "%"}</span>
          <ChevronDown size={16} className={open ? "rotated" : ""} />
        </button>
        {open && <Movement row={row} />}
      </article>;
    })}
    {!rows.length && <p>当前筛选下暂无股票。</p>}
    <p className="radar-meta">定时采集，各股票报价时间可能不同。筛选保留原榜排名。股票池可能包含停牌股票。
      <a href={CHINA_MOVERS_URL} target="_blank" rel="noreferrer">查看新浪原榜 ↗</a></p>
  </>;
}
