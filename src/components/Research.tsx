import { useMemo, useState } from "react";
import type { Profile } from "@/lib/finance";
import { dedicatedFund, kindLabel, latestPrice, searchSecurities, ticker } from "@/lib/portfolio";
import type { Portfolio } from "./usePortfolio";
import StockValuation from "./StockValuation";
import MarketMethods from "./MarketMethods";
import FundValuation from "./FundValuation";
import "../research.css";

export default function Research({ portfolio, profile, symbol, privacy }: {
  portfolio: Portfolio; profile: Profile; symbol: string; privacy: boolean;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchSecurities(portfolio.directory, query), [portfolio.directory,query]);
  const positions = profile.positions || [];
  const selected = symbol || positions[0]?.symbol || "AAPL";
  const item = portfolio.items.get(selected) || portfolio.directory.get(selected);
  const units = selected === dedicatedFund ? profile.fundUnits : positions.find(p => p.symbol === selected)?.units || 0;
  const quote = latestPrice(item);
  const source = quote && (item?.sources?.[quote.date] || item);
  return <div className="research">
    <section className="panel research-picker">
      <h2>用行情检验你的假设</h2>
      <p>先看历史波动，再改变假设，观察未来价格和持仓金额会怎样变化。这里的输入只用于本次测算，切换标的或离开页面后重置。</p>
      <label>选择研究标的<input type="search" placeholder="输入股票、基金或指数名称和代码" value={query} onChange={e => setQuery(e.target.value)} /></label>
      {query.trim() && <div className="research-results">{results.slice(0,12).map(row =>
        <a key={row.symbol} href={"#research/" + row.symbol} onClick={() => setQuery("")}>{row.name} · {ticker(row.symbol)} · {kindLabel[row.kind]}</a>)}
        {!results.length && <p>{portfolio.loading ? "正在读取目录…" : "未找到，请尝试完整代码。"}</p>}
        {results.length > 12 && <small>显示前 12 项，请输入更完整的名称或代码。</small>}</div>}
      {!!positions.length && <label>从我的自选切换<select value={positions.some(p => p.symbol === selected) ? selected : ""} onChange={e => { setQuery(""); location.hash = "#research/" + e.target.value; }}>
        <option value="" disabled>选择已关注的标的</option>{positions.map(p => <option key={p.symbol} value={p.symbol}>{p.name} · {ticker(p.symbol)}</option>)}
      </select></label>}
      {!symbol && !positions.length && <small>先用苹果股票展示。搜索可换成你关心的标的，无需先录入持仓。</small>}
      <small>行情有延迟。补充历史时只向行情服务查询代码。估值假设请用同期财报、基金公告或你自己的判断核对。</small>
    </section>
    {!item ? <p className="panel">{portfolio.loading ? "正在读取标的…" : "暂无这个代码的资料，请重新搜索。"}</p> : <>
      <section className="panel research-quote">
        <div><small>{ticker(selected)} · {kindLabel[item.kind]}</small><h2>{item.name}</h2></div>
        <div><b>{quote ? quote.value.toLocaleString("zh-CN",{maximumFractionDigits:6}) + " " + (item.kind === "index" ? "点" : item.currency) : "行情待补"}</b>
          {source && quote && <small>{quote.date} · <a href={source.url} target="_blank" rel="noreferrer">{source.provider} ↗</a></small>}</div>
        <a href={"#watchlist/" + selected}>关注或管理持仓 →</a>
      </section>
      {quote && <section className="panel"><MarketMethods item={item} day={quote.date} units={units} privacy={privacy} /></section>}
      {item.kind === "stock" && <nav className="brief-source-links" aria-label="结合这只股票学习">
        <a href="#learn/candle-basics">从 K 线读价格</a>
        <a href="#learn/stock-statements">读懂三张报表</a>
        <a href="#learn/stock-multiples">理解估值倍数</a>
        <a href="#learn/stock-thesis">写下研究判断 →</a>
      </nav>}
      <section className="panel" key={selected}>{item.kind === "stock" ?
        <StockValuation price={quote?.value ?? null} currency={item.currency} units={units} privacy={privacy} symbol={selected} />
        : item.kind === "index" ? <p>指数点位用于观察市场。要估算持仓影响，可切换到实际跟踪的基金，核对净值、费用和跟踪偏差。</p>
        : <FundValuation spot={quote?.value ?? null} etf={item.kind === "etf"} units={units} currency={item.currency} privacy={privacy} date={quote?.date || ""} />}</section>
    </>}
  </div>;
}
