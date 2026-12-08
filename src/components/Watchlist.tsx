import { useMemo, useState } from "react";
import { Search, Star } from "lucide-react";
import { EMPTY_PROFILE, money, type Profile } from "@/lib/finance";
import { ECB_URL } from "@/lib/fx-history";
import { readPositions, type Position } from "@/lib/positions";
import { bucketLabel, dedicatedFund, kindLabel, searchSecurities, ticker, type Security } from "@/lib/portfolio";
import type { EditBase } from "@/lib/profile-storage";
import type { Portfolio } from "./usePortfolio";

interface Props {
  portfolio: Portfolio;
  profile: Profile;
  saved: Profile | null;
  base: EditBase | null;
  save: (value: Profile, base: EditBase) => Promise<boolean>;
  editFund: () => void;
  privacy: boolean;
  initialQuery: string;
  status: string;
}

function newPosition(item: Security): Position {
  const { symbol, name, kind, currency } = item;
  const bucket = /黄金ETF|实物黄金|黄金交易/.test(name) || ["GLD", "IAU"].includes(symbol) ? "gold"
    : /国债|债券|货币基金/.test(name) || ["BND", "TLT", "IEF"].includes(symbol) ? "stable" : "equity";
  return { symbol, name, kind, currency, bucket, units: 0, cost: null, manualPrice: null };
}

function Editor({ row, submit, close, busy }: {
  row: Position; submit: (value: Position) => void; close: () => void; busy: boolean;
}) {
  const [units, setUnits] = useState(row.units ? String(row.units) : "");
  const [cost, setCost] = useState(row.cost === null ? "" : String(row.cost));
  const [price, setPrice] = useState(row.manualPrice === null ? "" : String(row.manualPrice));
  const [bucket, setBucket] = useState(row.bucket);
  const unit = row.kind === "stock" ? "股" : "份";
  const currency = row.currency === "USD" ? "美元" : "人民币元";
  return <form className="watch-editor" onSubmit={event => {
    event.preventDefault();
    submit({ ...row, units: Number(units), cost: cost ? Number(cost) : null, manualPrice: price ? Number(price) : null, bucket });
  }}>
    <h3>{row.name} · {ticker(row.symbol)}</h3>
    <p>数量留空或填 0 表示仅关注。成本填写目前剩余持仓的总成本。请从现金和其他已录入资产中扣除重复金额。</p>
    <div className="watch-fields">
      <label>持有数量（{unit}）<input type="number" min="0" step="any" placeholder="例如 100" value={units} onChange={e => setUnits(e.target.value)} /></label>
      <label>剩余总成本（{currency}）<input type="number" min="0" step="any" placeholder="选填，例如 5000" value={cost} onChange={e => setCost(e.target.value)} /></label>
      <label>缺行情时的手动单价（{currency}）<input type="number" min="0" step="any" placeholder="选填，例如 50.25" value={price} onChange={e => setPrice(e.target.value)} /></label>
      <label>资金规划分类<select value={bucket} onChange={e => setBucket(e.target.value as Position["bucket"])}>
        {Object.entries(bucketLabel).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
      </select></label>
    </div>
    <p>请按实际投资方向核对分类。分类影响资产分配和压力测算。手动价格只用于当前估值。</p>
    {row.units > 0 && !Number(units) && <p className="warning-box">保存后将移除这笔持仓的数量与成本，保留关注。</p>}
    <div className="watch-actions"><button type="submit" disabled={busy} className="button primary">保存持仓</button>
      <button type="button" disabled={busy} onClick={close} className="button secondary">取消</button></div>
  </form>;
}

export default function Watchlist({ portfolio, profile, saved, base, save, editFund, privacy, initialQuery, status }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [limit, setLimit] = useState(8);
  const [draft, setDraft] = useState<{ row: Position; base: EditBase } | null>(null);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const personal = profile.mode === "personal" ? profile : saved || EMPTY_PROFILE;
  const positions = personal.positions || [];
  const results = useMemo(() => searchSecurities(portfolio.directory, query), [portfolio.directory, query]);
  const disabled = busy || !base || !!draft;
  const show = (value: number | null) => privacy ? "••••" : value === null ? "待补" : "¥" + money(value, 2);
  async function apply(row: Position, remove = false) {
    const opened = draft?.base || base;
    if (!opened || !base || busy) return;
    setBusy(true); setNotice("");
    try {
      if (opened.key !== base.key || opened.revision !== base.revision) throw Error("档案版本已变化，请重新核对持仓。");
      const updated = positions.filter(item => item.symbol !== row.symbol);
      if (!remove) updated.unshift(row.units > 0 ? row : { ...row, cost: null, manualPrice: null });
      if (!await save({ ...personal, positions: readPositions(updated) }, opened)) throw Error("保存尚未确认，请查看档案状态。");
      setDraft(null); setQuery("");
    } catch (error) { setNotice(error instanceof Error ? error.message : "保存失败，请重试。"); }
    finally { setBusy(false); }
  }
  function edit(row: Position) {
    if (!base) return;
    if (privacy) { setNotice("当前已隐藏金额。请在总览中打开金额显示后再编辑持仓。"); return; }
    setNotice(""); setDraft({ row, base });
    requestAnimationFrame(() => document.querySelector(".watch-editor")?.scrollIntoView({ block: "center" }));
  }
  return <section className="panel watchlist" id="watchlist">
    <div className="watch-heading"><h2>我的自选与持仓</h2><a href="#morning-brief">查看我的晨报 →</a></div>
    <p>关注后，晨报会追踪涨跌、新闻和政策。录入股数或基金份额后，还会计算对资金的影响。</p>
    {profile.mode === "demo" && <p className="warning-box">{saved ? "正在查看演示。保存自选会切回你的个人档案。" : "首次保存会建立空白个人档案，演示金额会自动移除。"}</p>}
    <label className="watch-search"><Search size={19} /><input aria-label="搜索股票和基金" type="search" placeholder="名称或代码，如茅台、510300、纳指、AAPL"
      value={query} onChange={e => { setQuery(e.target.value); setLimit(8); }} /></label>
    <small>{portfolio.loading ? "正在载入完整目录…" : portfolio.error ? "完整目录暂时不可用，当前显示已加载的标的。" : `可搜索 ${portfolio.directory.size.toLocaleString("zh-CN")} 项。请核对交易所、代码和基金份额类别。`}
      补充历史行情时，浏览器会向腾讯证券或天天基金查询标的代码。持仓数量与成本在本机计算。</small>
    {query.trim() && <div className="watch-results">
      {results.slice(0, limit).map(item => {
        const followed = positions.some(p => p.symbol === item.symbol);
        const dedicated = item.symbol === dedicatedFund;
        return <div className="watch-row" key={item.symbol}>
          <div><strong>{item.name}</strong><small>{ticker(item.symbol)} · {kindLabel[item.kind]} · {item.currency}</small></div>
          <div className="watch-actions">
            <button className="button secondary" disabled={disabled || followed} onClick={() => void apply(newPosition(item))}><Star size={14} />{followed ? "已关注" : "关注"}</button>
            {item.kind !== "index" && <button className="button primary" disabled={disabled} onClick={() => dedicated ? editFund() : edit(positions.find(p => p.symbol === item.symbol) || newPosition(item))}>{dedicated ? "在资产档案录入" : "录入持仓"}</button>}
          </div>
        </div>;
      })}
      {!results.length && !portfolio.loading && <p>未找到匹配项，请尝试完整代码或其他名称。</p>}
      {results.length > limit && <button className="text-button" onClick={() => setLimit(limit + 12)}>更多结果（共 {results.length} 项）</button>}
    </div>}
    {draft && <Editor key={draft.row.symbol} row={draft.row} submit={row => void apply(row)} close={() => setDraft(null)} busy={busy || !base} />}
    {notice && <p className="warning-box" role="alert">{notice}</p>}
    {status && <p className="watch-status" role="status">{status}</p>}
    <h3>已关注 {positions.length} 项</h3>
    {positions.map(row => {
      const value = portfolio.values.rows.find(item => item.position.symbol === row.symbol);
      const dedicated = row.symbol === dedicatedFund;
      const item = portfolio.items.get(row.symbol);
      const source = value?.quote && (item?.sources?.[value.quote.date] || item);
      return <div className="watch-row" key={row.symbol}>
        <div><strong>{row.name}</strong><small>{ticker(row.symbol)} · {kindLabel[row.kind]} · {dedicated ? "份额由资产档案管理" : row.units ? bucketLabel[row.bucket] : "仅关注"}</small>
          {value?.price != null && <small>{value.quote?.date || "手动估值"} · {privacy && !value.quote ? "••••" : value.price} {row.kind === "index" ? "点" : row.currency}</small>}
          {source && <small><a href={source.url} target="_blank" rel="noreferrer">{source.provider} ↗</a></small>}
          {value?.price == null && <small>暂无可用报价</small>}
          {row.units > 0 && <p>{privacy ? "••••" : row.units} {row.kind === "stock" ? "股" : "份"} · 市值 {show(value?.value ?? null)} · 浮盈亏 {show(value?.pnl ?? null)}</p>}
        </div>
        <div className="watch-actions">
          <a href={"#research/" + row.symbol}>估值与趋势</a>
          {row.kind !== "index" && <button disabled={disabled} className="button secondary" onClick={() => dedicated ? editFund() : edit(row)}>编辑持仓</button>}
          <button disabled={disabled} className="text-button" onClick={() => {
            if (window.confirm(`移除对「${row.name}」的关注${row.units ? "及这笔持仓记录" : ""}？`)) void apply(row, true);
          }}>移除</button>
        </div>
      </div>;
    })}
    {positions.some(row => row.currency === "USD" && row.units > 0) && <small>美元市值与美元成本差额按同一参考汇率折算，实际换汇损益另计。
      <a href={ECB_URL} target="_blank" rel="noreferrer">欧洲央行参考汇率 {portfolio.values.fxDate} {portfolio.values.rate?.toFixed(4) ?? "待补"} ↗</a></small>}
  </section>;
}
