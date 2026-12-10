"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowUpRight, Bell, BookOpen, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Coins, Download, Eye, EyeOff, FileText, Globe2, Landmark, LayoutDashboard, Leaf, Menu, PieChart, Plus, RefreshCw, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Star, Target, TrendingUp, Wallet, X } from "lucide-react";
import { calculate, money, quoteFresh, RISK_MIX, type Profile, type Risk } from "@/lib/finance";
import { NASDAQ_SOURCE_URL, type Market } from "@/lib/market";
import { loadMarket } from "@/lib/browser-market";
import { GuidedPlan } from "./components/GuidedPlan";


import { HoldingsScenario } from "./components/HoldingsScenario";
import { useMarketSnapshot } from "./components/useMarketSnapshot";
import { readChinaRadar } from "@/lib/china-radar";
import { PolicyUpdates } from "./components/PolicyUpdates";
import { DomesticGoldCard } from "./components/DomesticGoldCard";
import { MorningBrief } from "./components/MorningBrief";
import { AssetEditor } from "./components/AssetEditor";

import "./information.css";
import { useProfileStore } from "./components/useProfileStore";
import { CloudProfileCard, profileStatus } from "./components/CloudProfileCard";
import { personalProfile, type EditBase } from "@/lib/profile-storage";

import { usePortfolio } from "./components/usePortfolio";
import "./watchlist.css";
const LearningCenter = lazy(async () => ({default: (await import("./components/LearningCenter")).LearningCenter}));
const AIWorkbench = lazy(async () => ({default: (await import("./components/AIWorkbench")).AIWorkbench}));
const Research = lazy(() => import("./components/Research"));
const Watchlist = lazy(() => import("./components/Watchlist"));
const MarketRadar = lazy(() => import("./components/MarketRadar"));

type View = "overview" | "market" | "watch" | "research" | "holdings" | "plan" | "learn" | "assistant" | "account" | "settings";
const NAV = [{ id: "overview", name: "总览", icon: LayoutDashboard }, { id: "market", name: "市场观察", icon: Activity }, { id: "watch", name: "我的自选", icon: Star }, { id: "research", name: "估值与趋势", icon: TrendingUp }, { id: "holdings", name: "我的持仓", icon: Wallet }, { id: "plan", name: "资金规划", icon: PieChart }, { id: "learn", name: "理财知识", icon: BookOpen }, { id: "assistant", name: "AI 助手", icon: Sparkles }, { id: "account", name: "个人中心", icon: ShieldCheck }] as const;
const TITLES = { overview: "总览", market: "市场观察", watch: "我的自选", research: "估值与趋势", holdings: "我的持仓", plan: "资金规划", learn: "理财知识", assistant: "AI 助手", account: "个人中心", settings: "数据与设置" };
function time(s?: string | null) { return s && Number.isFinite(Date.parse(s)) ? new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(s)) : "时间未提供"; }
function Badge({ children, tone = "" }: { children: ReactNode; tone?: string }) { return <span className={`badge ${tone}`}>{children}</span>; }
function Modal({ title, children, close, wide = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    const old = document.body.style.overflow, before = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden"; ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      if (e.key !== "Tab") return;
      const nodes = ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, a[href]');
      if (!nodes?.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = old; document.removeEventListener("keydown", onKey); before?.focus(); };
  }, []);
  return <div className="modal-backdrop" onClick={close}><div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={e => e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="关闭" onClick={close}><X size={21} /></button></div>{children}</div></div>;
}
function Chart({ market }: { market: Market | null }) {
  const [kind, setKind] = useState<"gold" | "nasdaq">("gold"), [period, setPeriod] = useState(63), [ma, setMa] = useState(true), [hover, setHover] = useState<number | null>(null);
  const all = market?.histories[kind] || [], rows = all.slice(-period), values = rows.map(p => p.value), low = values.length ? Math.min(...values) * .99 : 0, high = values.length ? Math.max(...values) * 1.01 : 1;
  const x = (i: number) => 10 + i / Math.max(1, rows.length - 1) * 565, y = (v: number) => 12 + (high - v) / (high - low || 1) * 170;
  const path = rows.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  const moving = rows.flatMap((_, i) => { const end = all.length - rows.length + i; return end >= 19 ? [{ i, value: all.slice(end - 19, end + 1).reduce((s, p) => s + p.value, 0) / 20 }] : []; });
  const index = hover ?? rows.length - 1, shown = rows[index];
  const previous = all[all.length - rows.length + index - 1];
  const daily = shown && previous && Date.parse(shown.date) - Date.parse(previous.date) <= 10 * 86400000
    ? (shown.value / previous.value - 1) * 100 : null;
  const change = rows.length > 1 ? (rows.at(-1)!.value / rows[0].value - 1) * 100 : null;
  const percent = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
  return <section className="panel chart-panel"><div className="panel-heading"><div className="chart-tabs">{(["gold", "nasdaq"] as const).map(k => <button key={k} className={kind === k ? "active" : ""} onClick={() => { setKind(k); setHover(null); }}>{k === "gold" ? "黄金期货" : "纳指100"}</button>)}</div><div className="segmented compact">{[[21, "1个月"], [63, "3个月"], [120, "全部"]].map(([n, label]) => <button key={n} className={period === n ? "active" : ""} onClick={() => { setPeriod(Number(n)); setHover(null); }}>{label}</button>)}</div></div><div className="chart-value"><strong>{shown ? money(shown.value, 2) : "—"}</strong>{daily !== null && <span className={daily >= 0 ? "up" : "down"}>较前收 {percent(daily)}</span>}<small>{shown?.date} · {kind === "gold" ? "美元/盎司" : "点"}</small></div>
    {rows.length > 1 ? <svg className="market-chart" viewBox="0 0 650 215" role="img" aria-label={kind === "gold" ? "COMEX黄金期货历史日线" : "纳指100指数历史日线"} onMouseLeave={() => setHover(null)} onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.min(rows.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width * 650 - 10) / 565 * (rows.length - 1))))); }}><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4a8d73" stopOpacity=".22" /><stop offset="100%" stopColor="#4a8d73" stopOpacity="0" /></linearGradient><clipPath id="chart-clip"><rect x="10" y="12" width="565" height="170" /></clipPath></defs>{[0, 1, 2, 3].map(i => { const v = low + (high - low) * i / 3; return <g key={i}><line x1="10" x2="575" y1={y(v)} y2={y(v)} stroke="#e8eeea" strokeDasharray="4 5" /><text x="589" y={y(v) + 4} className="axis-label">{money(v)}</text></g>; })}<g clipPath="url(#chart-clip)"><path d={`${path} L575,182 L10,182 Z`} fill="url(#area)" /><path d={path} fill="none" stroke="#367b60" strokeWidth="2.5" strokeLinejoin="round" />{ma && <path d={moving.map((p, i) => `${i ? "L" : "M"}${x(p.i)},${y(p.value)}`).join(" ")} fill="none" stroke="#c5a269" strokeWidth="1.5" strokeDasharray="5 4" />}</g>{[0, Math.floor(rows.length / 2), rows.length - 1].map((i, k) => <text key={k} x={x(i)} y="211" textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"} className="axis-label">{rows[i]?.date.slice(5).replace("-", "/")}</text>)}{hover !== null && rows[hover] && <g><line x1={x(hover)} x2={x(hover)} y1="12" y2="182" stroke="#b5cbbd" strokeDasharray="3 3" /><circle cx={x(hover)} cy={y(rows[hover].value)} r="4" fill="#347456" stroke="#fff" strokeWidth="2" /></g>}</svg> : <div className="chart-empty"><Activity size={30} /><p>历史行情暂不可用</p></div>}
    <div className="chart-footer"><span><i />{kind === "gold" ? "COMEX连续期货 · 日K" : <a href={NASDAQ_SOURCE_URL} target="_blank" rel="noreferrer">Nasdaq / FRED · 美股收盘 ↗</a>}</span><button onClick={() => setMa(!ma)} className={ma ? "active" : ""}><i />20日均线</button>{change !== null && <span>区间涨跌 {percent(change)}</span>}{kind === "gold" && <small>含未收盘数据</small>}</div></section>;
}
function Editor(props: { profile: Profile; save: (p: Profile) => Promise<boolean>; close: () => void }) { return <AssetEditor {...props} Modal={Modal} />; }
function learningDestination(hash: string) {
  return /^#learn\/[a-z0-9-]{1,80}$/.test(hash) ? { id: hash.slice(7) } : undefined;
}
export default function Home() {
  const store = useProfileStore(), { profile } = store;
  const [initialLesson] = useState(() => learningDestination(window.location.hash));
  const [view, setView] = useState<View>(store.returningFromEmail || window.location.hash === "#chatgpt" ? "account" : initialLesson ? "learn" : "overview"), [market, setMarket] = useState<Market | null>(null), [loading, setLoading] = useState(true), [networkError, setNetworkError] = useState("");
  const [editing, setEditBase] = useState<EditBase | null>(null), [privacy, setPrivacy] = useState(false), [mobile, setMobile] = useState(false), [details, setDetails] = useState(false), [notices, setNotices] = useState(false), [toast, setToast] = useState(""), [now, setNow] = useState(0), [lesson, setLesson] = useState(initialLesson?.id || "map");
  // Keep an opened assistant mounted so navigating to a lesson preserves drafts and pending replies.
  const assistantActive = view === "assistant" || view === "account";
  const [assistantOpened, setAssistantOpened] = useState(assistantActive);
  useEffect(() => { if (assistantActive) setAssistantOpened(true); }, [assistantActive]);
  const [equityShock, setEquityShock] = useState(30), [goldShock, setGoldShock] = useState(15);
  const inFlight = useRef(false), importRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setNow(Date.now()); }, []);
  useEffect(() => { setEditBase(null); }, [store.user?.id]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4500); return () => clearTimeout(t); }, [toast]);
  async function refresh() {
    if (inFlight.current) return; inFlight.current = true; setLoading(true);
    try { const d = await loadMarket(); if (!d.quotes || !d.histories) throw Error(); setMarket(d); setNetworkError(""); setNow(Date.now()); }
    catch { setNetworkError("行情连接暂不可用，已有数据保留。请稍后刷新。"); }
    finally { inFlight.current = false; setLoading(false); }
  }
  useEffect(() => { void refresh(); const t = setInterval(() => { setNow(Date.now()); if (document.visibilityState === "visible") void refresh(); }, 60000); return () => clearInterval(t); }, []);
  const quote = (id: string) => market?.quotes.find(q => q.id === id), g = quote("gold"), fx = quote("fx"), dxy = quote("dxy");
  const fresh = market?.mode !== "snapshot" && !networkError && quoteFresh(g?.asOf, now) && quoteFresh(fx?.asOf, now) && Math.abs(Date.parse(g!.asOf!) - Date.parse(fx!.asOf!)) <= 300000;
  const goldPrice = fresh && g && fx ? g.value * fx.value / 31.1034768 : null;
  const fundDate = market?.fund?.date, navOkay = !!fundDate && now > 0 && Date.parse(fundDate + "T00:00:00+08:00") <= now && now - Date.parse(fundDate + "T00:00:00+08:00") < 864000000;
  const domestic = useMarketSnapshot("china-radar.json", readChinaRadar);
  const [watchQuery, setWatchQuery] = useState("");
  const [researchSymbol, setResearchSymbol] = useState("");
  const portfolio = usePortfolio(profile, domestic.snapshot, view === "watch" || view === "research", view === "research" ? researchSymbol : "");
  const partial = portfolio.values.totals;
  useEffect(() => {
    if (view === "watch" && profile.mode === "demo" && store.saved) store.restoreSaved();
  }, [view, profile.mode, store.saved]);
  const c = useMemo(() => calculate(profile, { extra: partial, gold: goldPrice, fund: navOkay ? market?.fund?.nav : null }, { equity: equityShock, gold: goldShock, stable: 3 }), [profile, partial, goldPrice, market?.fund?.nav, navOkay, equityShock, goldShock]);
  const profileIncomplete = partial.missingPrices > 0 || profile.emergencyMonths <= 0 || profile.expense + profile.monthlyDebt <= 0 || (profile.goldGrams > 0 && c.goldPrice <= 0) || (profile.fundUnits > 0 && c.fundPrice <= 0);
  const show = (n: number, d = 0) => privacy ? "••••••" : money(n, d);
  function setEditing(open: boolean) {
    if (open && !store.editBase) { setToast("正在读取或保存资金档案，请稍后再录入。"); return; }
    setEditBase(open ? store.editBase : null);
  }
  async function save(p: Profile, base = store.editBase) {
    if (!base) { setToast("正在读取或保存资金档案，请稍后重试。"); return false; }
    const result = await store.save(p, false, base); if (result) setEditBase(null); return result;
  }

  const briefProps = { portfolio, market, china: domestic.snapshot, profile, privacy, loadingProfile: store.phase === "starting" || store.phase === "loading", editProfile: () => setEditing(true) };
  function setRisk(risk: Risk) { store.setRisk(risk); }
  function selectLesson(topic: string) {
    setLesson(topic);
    window.history.replaceState(window.history.state, "", "#learn/" + topic);
  }
  useEffect(() => {
    function readLink() {
      const linked = learningDestination(window.location.hash);
      if (window.location.hash.startsWith("#research")) {
        setResearchSymbol(window.location.hash.split("/")[1] || "");
        setView("research"); setMobile(false);
        requestAnimationFrame(() => window.scrollTo({ top: 0 }));
      }
      else if (window.location.hash.startsWith("#watchlist")) {
        setWatchQuery(window.location.hash.split("/")[1] || "");
        setView("watch"); setMobile(false);
        requestAnimationFrame(() => window.scrollTo({ top: 0 }));
      }
      else if (linked) {
        setLesson(linked.id); setView("learn"); setMobile(false);
        window.scrollTo({ top: 0 });
      }
      else if (window.location.hash === "#morning-brief") {
        setView("overview"); setMobile(false);
        requestAnimationFrame(() => document.getElementById("morning-brief")?.scrollIntoView());
      }
      else if (window.location.hash === "#market-radar") {
        setView("market"); setMobile(false);
        requestAnimationFrame(() => document.getElementById("market-radar")?.scrollIntoView());
      }
      else if (window.location.hash === "#chatgpt") {
        setView("account"); setMobile(false);
        requestAnimationFrame(() => document.getElementById("chatgpt-heading")?.scrollIntoView());
      }
    }
    if (window.location.hash.startsWith("#research") || window.location.hash.startsWith("#watchlist") || ["#morning-brief", "#market-radar", "#chatgpt"].includes(window.location.hash)) readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);
  const go = (v: View, topic = "map") => {
    if (v === "learn") selectLesson(topic);
    else if (v === "research") {
      setResearchSymbol("");
      window.history.replaceState(window.history.state, "", "#research");
    }
    else if (v === "watch") {
      setWatchQuery("");
      window.history.replaceState(window.history.state, "", "#watchlist");
    }
    else if (window.location.hash.startsWith("#research") || window.location.hash.startsWith("#watchlist") || window.location.hash.startsWith("#learn/") || ["#morning-brief", "#market-radar", "#chatgpt"].includes(window.location.hash)) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    setView(v); setMobile(false); window.scrollTo({ top: 0, behavior: "smooth" });
  };
  function learn(topic: string) { go("learn", topic); }
  const exportData = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], { type: "application/json" })), a = document.createElement("a"); a.href = url; a.download = "青览-资金档案.json"; a.click(); URL.revokeObjectURL(url); setToast("资金档案已导出。"); };
  const factorsReady = market?.mode !== "snapshot" && !networkError && quoteFresh(g?.asOf, now) && quoteFresh(dxy?.asOf, now) && Math.abs(Date.parse(g?.asOf || "") - Date.parse(dxy?.asOf || "")) <= 300000;
  const factors = [
    { title: "美元与黄金", icon: Globe2, tag: "相关线索", fact: factorsReady && g && dxy ? `黄金 ${g.change >= 0 ? "+" : ""}${g.change.toFixed(2)}%，美元指数 ${dxy.change >= 0 ? "+" : ""}${dxy.change.toFixed(2)}%。` : "缺少新鲜且同步的报价，暂不判断当日方向。", text: factorsReady && g && dxy ? Math.abs(g.change) < 0.005 || Math.abs(dxy.change) < 0.005 ? "至少一项涨跌幅显示为0.00%，当前精度不足以比较方向；还需核对报价与其他证据。" : g.change * dxy.change < 0 ? "两者反向变化，与美元计价效应一致；尚不能确认是今天涨跌的主要原因。" : "两者同向变化，美元强弱不足以解释行情，还需结合实际利率与资金流。" : "美元变化会影响黄金的购买成本，相关关系只能辅助解释。" },
    { title: "利率与宏观事件", icon: Landmark, tag: "待补证据", fact: "官方发布区用于核对原始公告；实时利率、通胀数值与完整新闻流尚未接入。", text: "实际利率影响黄金持有成本与成长股估值。公告标题和时间不能单独证明今天涨跌的原因。" },
    { title: "汇率与你的收益", icon: TrendingUp, tag: "传导机制", fact: goldPrice ? `现货理论折算约 ${money(goldPrice, 2)} 元/克。` : "人民币参考价等待同步金价与汇率。", text: "境内金价还受溢价与点差影响；QDII人民币收益同时受海外资产、汇率及费用影响。" },
  ];
  function reasons() { return <section className="panel"><div className="panel-heading"><h2><Sparkles size={18} />为什么会这样</h2><Badge>有依据地解释</Badge></div><div className="factor-list">{factors.map(f => <div className="factor" key={f.title}><span className="factor-icon"><f.icon size={18} /></span><div><div className="factor-title"><h3>{f.title}</h3><Badge>{f.tag}</Badge></div><p className="factor-fact">{f.fact}</p><p>{f.text}</p></div></div>)}</div><div className="insight-note"><CircleHelp size={15} /><button className="text-button" onClick={() => learn("macro-transmission")}>学会检验利率怎样影响估值<ChevronRight size={15} /></button></div></section>; }
  function action() {
    const title = profile.mode === "demo" ? "先让规划认识你" : c.monthlyDeficit ? "先修复每月现金流" : c.reserveGap ? "先补齐现金预留" : "让资金分配有依据";
    const text = profile.mode === "demo" ? "目前展示的是示例资金。填入真实收支、持仓与用款目标，就能得到属于你的计算结果。" : c.monthlyDeficit ? "每月收支缺口 ¥" + show(c.monthlyDeficit) + "，先核对收入、支出与还款，再考虑新增投资。" : c.reserveGap ? "现金预留还差 ¥" + show(c.reserveGap) + "，新增资金优先填补应急金和近期用款。" : "在资金规划中补齐用款期限、收入稳定性和产品理解程度，比较带约束的候选金额，并查看每个金额的计算理由。";
    return <section className="panel action-panel"><div className="panel-heading"><h2>接下来可以做</h2><Target size={19} /></div><div className="action-lead"><span><Leaf size={19} /></span><h3>{title}</h3></div><p>{text}</p><div className="action-checks"><span><CheckCircle2 size={15} />应急金目标<b>¥{show(c.emergency)}</b></span><span><CheckCircle2 size={15} />每月收支结余<b>¥{show(c.surplus)}</b></span><span><ShieldCheck size={15} />{profileIncomplete ? "待核对现金安排" : "现金预留后余额"}<b>{profileIncomplete ? "待补齐条件" : `¥${show(c.freeCash)}`}</b></span></div><button className="button primary full" onClick={() => profile.mode === "demo" ? setEditing(true) : go("plan")}>{profile.mode === "demo" ? "填写我的资金档案" : "调整我的资金计划"}</button><small>计算辅助你决策，具体交易在原平台确认。</small></section>;
  }
  function allocation() {
    const items = [{ label: "现金与存款", value: profile.cash, color: "#386f5b" }, { label: "黄金类", value: c.goldAssets, color: "#c5a46b" }, { label: "权益类", value: c.equityAssets, color: "#7094aa" }, { label: "稳健持仓", value: c.extra.stable, color: "#ab91b4" }]; let offset = 0;
    return <section className="panel allocation-panel"><div className="panel-heading"><h2>资产分布</h2><button className="text-button" onClick={() => go("plan")}>查看规划<ChevronRight size={15} /></button></div><div className="donut-wrap"><svg viewBox="0 0 210 210" role="img" aria-label="资产分布"><circle cx="105" cy="105" r="77" fill="none" stroke="#eef2ef" strokeWidth="23" />{items.map(i => { const f = c.total ? i.value / c.total : 0, current = offset; offset += f * 100; return <circle key={i.label} cx="105" cy="105" r="77" pathLength="100" fill="none" stroke={i.color} strokeWidth="23" strokeDasharray={`${f * 100} ${100 - f * 100}`} strokeDashoffset={-current} transform="rotate(-90 105 105)" />; })}<text x="105" y="99" textAnchor="middle" className="donut-label">已录入资产</text><text x="105" y="126" textAnchor="middle" className="donut-total">{privacy ? "••••" : `${money(c.total / 10000, 2)}万`}</text></svg></div><div className="allocation-legend">{items.map(i => <div key={i.label}><span><i style={{ background: i.color }} />{i.label}</span><b>¥{show(i.value)}</b><small>{c.total ? (i.value / c.total * 100).toFixed(1) : "0.0"}%</small></div>)}</div><p className="footnote">{profile.mode === "demo" ? "示例资产 · 手动估值，供体验计算" : "仅统计已录入资产，未扣全部负债"}</p></section>;
  }
  function cards() { return <><DomesticGoldCard snapshot={market?.domesticGold} /><div className="market-cards">{[{ id: "gold", label: "国际现货黄金", sub: "XAU / USD", icon: Coins }, { id: "nasdaq", label: "纳斯达克100指数", sub: "NASDAQ 100 INDEX", icon: TrendingUp }, { id: "dxy", label: "美元指数", sub: "DXY", icon: Globe2 }, { id: "fx", label: "美元兑人民币", sub: "USD / CNY", icon: RefreshCw }].map((s, i) => { const q = quote(s.id); return <article className="market-card" key={s.id}><div className="market-card-top"><span className={`mini-icon tone-${i}`}><s.icon size={16} /></span><span>{s.label}</span><i className={`quote-dot ${q && quoteFresh(q.asOf, now) && market?.mode !== "snapshot" && !networkError ? "fresh" : ""}`} /></div><div className="quote-price"><strong>{q ? money(q.value, s.id === "fx" ? 4 : 2) : "—"}</strong>{q && <span className={q.change >= 0 ? "up" : "down"}>{q.change >= 0 ? "+" : ""}{q.change.toFixed(2)}%</span>}</div><div className="quote-meta"><span>{s.id === "nasdaq" ? <a href={NASDAQ_SOURCE_URL} target="_blank" rel="noreferrer">FRED ↗</a> : s.sub}</span><span>{s.id === "nasdaq" && q ? market?.histories.nasdaq.at(-1)?.date + " 收盘" : market?.mode === "snapshot" ? "历史快照" : q ? time(q.asOf) : loading ? "连接中" : "获取失败"}</span></div></article>; })}</div></>; }
  function fund() { const f = market?.fund; return <section className="panel fund-panel"><div className="panel-heading"><h2><TrendingUp size={18} />你的纳指基金观察</h2><Badge tone="gold">QDII · 非盘中价</Badge></div><div className="fund-content"><div><h3>万家纳斯达克100指数发起式（QDII）C</h3><p>019442 · 跟踪纳斯达克100指数</p></div><div><span>最新公布单位净值</span><strong>{f ? money(f.nav, 4) : "—"}</strong><small>净值日期 {f?.date || "暂无"}</small></div><div><span>净值日涨跌</span><strong className={f && f.change >= 0 ? "up" : "down"}>{f ? `${f.change >= 0 ? "+" : ""}${f.change.toFixed(2)}%` : "—"}</strong><small>{f?.buyStatus || "申购状态待获取"}</small></div></div><p className="footnote">净值、指数收盘点位和平台申赎价格口径不同。限额以<a href="https://www.wjasset.com/products/qdii/019442/index.html" target="_blank" rel="noreferrer">基金公司及销售平台公告</a>为准。</p></section>; }
  const summary = <div className="summary-grid"><article className="summary-card hero-card"><div className="summary-label">{partial.missingPrices ? "已估值资产小计（元）" : "已录入总资产（元）"}<button aria-label={privacy ? "显示金额" : "隐藏金额"} onClick={() => setPrivacy(!privacy)}>{privacy ? <EyeOff size={16} /> : <Eye size={16} />}</button></div><strong>{show(c.total, 2)}</strong><div className="hero-bottom"><span>{partial.missingCosts || partial.missingPrices ? "可算浮盈亏小计" : "持仓浮动盈亏"}</span><b>{privacy ? "••••" : `${c.pnl >= 0 ? "+" : "−"}¥${money(Math.abs(c.pnl))}`}</b></div><div className="hero-art" aria-hidden="true"><i /><i /><i /></div></article><article className="summary-card"><div className="summary-label">{profileIncomplete ? "预留后现金（待核对）" : "可新增投资现金"}<Wallet size={17} /></div><strong>¥{show(c.freeCash)}</strong><p>{profileIncomplete ? "未填预留按0扣除，需补齐条件" : "已扣应急、目标与还款预留"}</p><small>资金规划的起点</small></article><article className="summary-card"><div className="summary-label">应急金覆盖月数<ShieldCheck size={17} /></div><strong>{privacy ? "••" : c.emergencyCoverage.toFixed(1)}<small> / {profile.emergencyMonths} 个月</small></strong><div className="progress"><i style={{ width: `${profile.emergencyMonths > 0 ? Math.min(100, c.emergencyCoverage / profile.emergencyMonths * 100) : 0}%` }} /></div><p>{c.reserveGap ? "现金预留尚有缺口" : "按当前录入数据计算"}</p></article><article className="summary-card"><div className="summary-label">每月可规划结余<Landmark size={17} /></div><strong>¥{show(c.surplus)}</strong><p>{c.monthlyDeficit ? `每月收支缺口 ¥${show(c.monthlyDeficit)}` : "税后收入 − 支出 − 每月还款"}</p><small>不把预期收益当收入</small></article></div>;
  function plan() { return <><GuidedPlan profile={profile} balances={c} privacy={privacy} edit={() => setEditing(true)} setRisk={setRisk} learn={learn} /><details className="template-details"><summary>查看原始比例模板与自定义情景</summary><p className="planner-help">以下是独立的模板对照与自定义跌幅实验，不包含上方的用款期限和理解程度约束。优先使用上方的带约束候选金额，勿将两套结果相加。</p><div className="plan-banner"><div><span className="eyebrow">先安排用途，再选择资产</span><h2>让资金分配，跟得上你的生活。</h2><p>先预留确定要用的钱，再用长期闲钱承担波动。</p></div><button className="button primary" onClick={() => setEditing(true)}><SlidersHorizontal size={17} />调整基础数据</button></div><div className="two-column"><section className="panel"><div className="panel-heading"><h2>你的资金去向</h2><Badge>{profile.mode === "demo" ? "示例测算" : "个人测算"}</Badge></div><div className="bucket-list">{[{ name: "应急金", desc: `${profile.emergencyMonths}个月生活费与固定还款`, value: c.emergency, icon: ShieldCheck }, { name: "近期目标与优先还款", desc: "明确用途的资金，单独预留", value: profile.nearTerm + profile.priorityDebt, icon: Target }, { name: "可长期规划资金", desc: "含已估值持仓与剩余现金", value: c.longTerm, icon: TrendingUp }].map((b, i) => <div className="bucket" key={b.name}><span className={`bucket-icon tone-${i}`}><b.icon size={20} /></span><div><h3>{b.name}</h3><p>{b.desc}</p></div><strong>¥{show(b.value)}</strong></div>)}</div>{c.reserveGap > 0 && <p className="warning-box">现金预留不足 ¥{show(c.reserveGap)}，新增结余优先补齐。</p>}<div className="equation">长期资金 = max(0，¥{show(c.total)} − ¥{show(c.emergency)} − ¥{show(profile.nearTerm + profile.priorityDebt)}) = ¥{show(c.longTerm)}</div></section><section className="panel"><div className="panel-heading"><h2>配置参考</h2><CircleHelp size={17} /></div><div className="segmented risk-segment">{(Object.keys(RISK_MIX) as Risk[]).map(r => <button key={r} className={profile.risk === r ? "active" : ""} onClick={() => setRisk(r)}>{RISK_MIX[r].name}</button>)}</div><div className="mix-bar">{(["stable", "equity", "gold"] as const).map((k, i) => <i key={k} style={{ width: `${RISK_MIX[profile.risk][k] * 100}%`, background: ["#386f5b", "#91aaa2", "#c5a46b"][i] }} />)}</div>{([{ key: "stable", label: "稳健资产 / 待配置现金" }, { key: "equity", label: "股票类基金" }, { key: "gold", label: "黄金" }] as const).map((i, n) => <div className="mix-row" key={i.key}><span><i style={{ background: ["#386f5b", "#91aaa2", "#c5a46b"][n] }} />{i.label}</span><small>{Math.round(RISK_MIX[profile.risk][i.key] * 100)}%</small><b>¥{show(c.target[i.key])}</b></div>)}<p className="footnote">比例是用于比较的模板，尚未完成完整风险测评，稳健资产也可能亏损。</p></section></div><div className="two-column"><section className="panel"><div className="panel-heading"><h2>下跌时，我能承受吗？</h2><Badge>假设情景 · 非预测</Badge></div><p className="description">拖动跌幅，比较现有持仓与目标配置的损失金额。</p><label className="range-field"><span>股票类基金下跌<b>{equityShock}%</b></span><input aria-label="股票类基金下跌幅度" type="range" min="0" max="60" value={equityShock} onChange={e => setEquityShock(Number(e.target.value))} /></label><label className="range-field"><span>黄金下跌<b>{goldShock}%</b></span><input aria-label="黄金下跌幅度" type="range" min="0" max="40" value={goldShock} onChange={e => setGoldShock(Number(e.target.value))} /></label><div className="stress-results"><div><span>现有持仓损失</span><strong>−¥{show(c.currentStress)}</strong></div><div><span>目标配置损失</span><strong>−¥{show(c.targetStress)}</strong></div><div><span>填写的承受金额</span><strong>¥{show(profile.maxLoss)}</strong></div></div><p className={c.currentStress > profile.maxLoss ? "warning-box" : "stress-status"}>{c.currentStress > profile.maxLoss ? "本情景超过你填写的承受金额。" : "本情景未超过你填写的承受金额。"}</p><p className="footnote">现有现金按0%，目标稳健资产按−3%变化，忽略税费与相关性变化。实际损失可能更大。</p></section><section className="panel"><div className="panel-heading"><h2>新增资金怎么安排</h2><Wallet size={18} /></div><div className="contribution"><span>每月可规划结余</span><strong>¥{show(c.surplus)}</strong><p>{c.reserveGap ? "优先补齐现金预留" : "可优先补足低于目标的资产类别"}</p></div><div className="plan-detail"><span>黄金距持仓成本上限</span><b>¥{show(Math.max(0, profile.goldBudget - profile.goldCost))}</b></div><div className="plan-detail"><span>黄金与目标金额差额</span><b>{c.goldAssets > c.target.gold ? "超出 " : "不足 "}¥{show(Math.abs(c.goldAssets - c.target.gold))}</b></div><div className="plan-detail"><span>本轮黄金条件测算上限</span><b>¥{show(c.conditionalGold)}</b></div><div className="insight-note"><CircleHelp size={15} /><span>取现金、预算、配置缺口、假设风险余量及7,000元批次中的较小值，仅为条件测算，未核验成交报价和费用。</span></div><button className="button secondary full" onClick={() => setEditing(true)}>更新收支与投资目标</button></section></div><section className="panel assumptions"><h3>这份规划怎么计算</h3><p>长期资金 = max(0，总资产 − 应急金 − 近期用款 − 额外还款预留)。已有持仓计入总资产，不重复扣除。月结余按当前收入和支出计算，模板不保证收益和亏损上限。</p></section></details></>; }
  return <div className="app-shell"><aside className={`sidebar ${mobile ? "is-open" : ""}`}><a href="#" className="brand" onClick={e => { e.preventDefault(); go("overview"); }}><span className="brand-symbol"><Leaf size={23} /></span><div><b>青览</b><small>把钱的事，看明白</small></div></a><div className="workspace-tag"><span className="workspace-icon">个</span><span>我的理财空间<small>PERSONAL WORKSPACE</small></span><ShieldCheck size={15} /></div><p className="nav-label">我的工作台</p><nav aria-label="主导航">{NAV.map(i => <button key={i.id} className={view === i.id ? "active" : ""} onClick={() => go(i.id)}><i.icon size={19} /><span>{i.name}</span>{view === i.id && <i />}</button>)}</nav><div className="sidebar-bottom"><div className="sidebar-tip"><Leaf size={22} /><h3>先照顾生活，再谈投资。</h3><p>好的计划，是让你在波动中也能从容生活。</p><button onClick={() => go("learn")}>慢慢建立理财常识<ChevronRight size={14} /></button></div><button className="settings-nav" onClick={() => go("settings")}><Settings2 size={18} />数据与设置</button><button className="user-card" aria-label="打开个人中心" onClick={() => go("account")}><span>我</span><div><b>我的个人空间</b><small>管理资料与 AI 账号</small></div><ShieldCheck size={16} /></button></div></aside>{mobile && <div className="mobile-shade" onClick={() => setMobile(false)} />}
  <div className="main-shell"><header className="topbar"><div><button className="icon-button mobile-menu" aria-label="打开导航" onClick={() => setMobile(!mobile)}><Menu size={21} /></button><span className="breadcrumb">我的工作台<ChevronRight size={14} /><b>{TITLES[view]}</b></span></div><div className="topbar-right"><button className="local-tag" onClick={() => go("account")}><ShieldCheck size={14} />{profileStatus(store)}</button><button className="icon-button" aria-label="查看提醒" onClick={() => setNotices(true)}><Bell size={19} /><i className="bell-dot" /></button><button className="avatar" aria-label="个人中心" onClick={() => go("account")}>我</button></div></header><main className="content">
  {view !== "learn" && <>
  <div className="page-heading"><div><div className="eyebrow">YOUR MONEY, IN PERSPECTIVE</div><h1>{view === "overview" ? "看清市场，安排好你的钱。" : TITLES[view]}</h1><p>{view === "overview" ? "从今天的市场变化，到适合自己的下一步。" : view === "plan" ? "把能承担的风险，换算成具体金额。" : view === "holdings" ? "统一记录成本，分清价格与净值。" : view === "account" ? "保存资金档案，管理数据库与 AI 账号。" : view === "assistant" ? "连接自己的模型，带着资料和问题一起讨论。" : "价格有时间，判断有依据。"}</p></div><div className="page-actions"><button className="button secondary refresh-button" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} className={loading ? "spinning" : ""} />{loading ? "更新中" : "刷新行情"}</button><button className="button primary" onClick={() => setEditing(true)}><Plus size={17} />录入资产</button></div></div><div className="context-row"><div><Badge tone={profile.mode === "demo" ? "gold" : "green"}>{profile.mode === "demo" ? "示例模式" : "个人档案"}</Badge><span>{profile.mode === "demo" ? "资金与持仓为演示数据；行情区独立获取市场数据。" : "按已录入资金与持仓计算，请及时更新实际成交。"}</span>{profile.mode === "demo" && <button className="text-button" onClick={() => setEditing(true)}>换成我的数据</button>}</div><button className="data-status" onClick={() => setDetails(true)}><i className={market?.mode === "online" && !networkError ? "status-dot" : "status-dot muted"} />{loading ? "正在更新数据" : networkError ? "连接异常" : market?.mode === "snapshot" ? `历史快照 ${time(market.snapshotAt)}` : market?.quotes.length ? `获取于 ${time(market.fetchedAt)}` : "暂无行情"}<CircleHelp size={14} /></button></div>{(networkError || market?.mode === "snapshot") && <div className="data-warning"><CircleHelp size={16} /><span>{networkError || `实时连接未成功，显示 ${time(market?.snapshotAt)} 抓取的真实行情快照，不用于即时价格触发。`}</span></div>}
  {profile.mode === "personal" && profileIncomplete && <div className="data-warning"><CircleHelp size={16} /><span>必要支出、应急月数或持仓估值尚需核对。未填数值按0计算，暂不生成新增风险投资安排。</span><button className="text-button" onClick={() => setEditing(true)}>补充档案</button></div>}
  </>}
  {view !== "account" && view !== "settings" && view !== "learn" && <div className="profile-save-notice" role="status"><ShieldCheck size={16} /><span>{store.message || `${profileStatus(store)}。登录云端后，可在其他设备恢复资产。`}</span><button className="text-button" onClick={() => go("account")}>管理资金档案</button></div>}
  {(view === "account" || view === "settings") && <CloudProfileCard key={store.user?.id || "guest"} store={store} privacy={privacy} />}
  {view !== "learn" && (partial.missingPrices > 0 || partial.missingCosts > 0) && <div className="data-warning"><span>自选持仓中，{partial.missingPrices} 项缺价格或汇率，未计入资产。{partial.missingCosts} 项缺成本，浮盈亏仅含可计算项。</span><a href="#watchlist">核对持仓</a></div>}
  {view === "research" && <Suspense fallback={<p className="panel">正在打开估值工具…</p>}><Research key={store.user?.id || "guest"} portfolio={portfolio} profile={profile} symbol={researchSymbol} privacy={privacy} /></Suspense>}
  {view === "watch" && <Suspense fallback={<p className="panel">正在打开自选…</p>}><Watchlist key={(store.user?.id || "guest") + "/" + watchQuery} portfolio={portfolio} profile={profile} saved={store.saved} base={store.editBase} save={save} editFund={() => setEditing(true)} privacy={privacy} initialQuery={watchQuery} status={store.message} /></Suspense>}
  {(view === "holdings" || view === "market" || view === "overview") && <div className="watch-entry"><a href="#watchlist"><Star size={17} />搜索股票和基金 · 管理自选与持仓</a><span>已关注 {profile.positions?.length || 0} 项，晨报按持有数量估算影响</span></div>}
  {view === "overview" && <>{summary}<MorningBrief {...briefProps} /><section className="learning-entry"><div><BookOpen size={23} /><div><h2>建立自己的投资知识框架</h2><p>从股票和 K 线入门，逐步读懂财报、估值和资产配置。每个阶段都可以写下自己的判断。</p></div></div><div><button className="button secondary" onClick={() => learn("map")}>打开知识地图</button><button className="button primary" onClick={() => go("plan")}>一步步分配资金</button></div></section><div className="section-heading"><h2>市场一览<span>跟踪与你相关的市场</span></h2><button className="text-button" onClick={() => go("market")}>A 股与美股异动<ChevronRight size={15} /></button></div>{cards()}<div className="chart-allocation"><Chart market={market} />{allocation()}</div><div className="two-column insights-grid">{reasons()}{action()}</div>{fund()}<PolicyUpdates /></>}
  {view === "market" && <>{cards()}<div id="market-radar"><Suspense fallback={<p className="panel">正在加载市场观察…</p>}><MarketRadar domestic={domestic} /></Suspense></div><MorningBrief {...briefProps} expandedByDefault /><div className="two-column"><Chart market={market} />{reasons()}</div>{fund()}<PolicyUpdates /><section className="panel assumptions"><h3>行情口径</h3><p>国内金价为上金所Au99.99延时报价，国际金价卡片为现货，图表为COMEX连续期货，不能直接替代。纳指 100 按美国交易日展示 FRED 收盘值，QDII 收益按基金披露的人民币净值计算。供应商真实延迟未知，缺失数据保留空值。</p></section></>}
  {view === "plan" && plan()}
  {view === "holdings" && <>{summary}<section className="panel holdings-panel"><div className="panel-heading"><h2>当前持仓</h2><button className="text-button" onClick={() => setEditing(true)}><SlidersHorizontal size={15} />编辑黄金和 019442</button></div><div className="table-scroll"><table><thead><tr><th>资产</th><th>数量 / 份额</th><th>估值单价</th><th>实际成本</th><th>参考市值</th><th>浮动盈亏</th></tr></thead><tbody>{[{ name: "黄金", sub: profile.useGoldQuote && goldPrice ? "国际金价理论折算" : "手动平台报价", units: profile.goldGrams, unit: "克", price: c.goldPrice, cost: profile.goldCost, value: c.goldValue, icon: Coins }, { name: "万家纳指100 C", sub: `019442 · ${profile.useFundNav && navOkay ? `净值 ${market?.fund?.date}` : "手动净值"}`, units: profile.fundUnits, unit: "份", price: c.fundPrice, cost: profile.fundCost, value: c.fundValue, icon: TrendingUp }].map(i => <tr key={i.name}><td><span className="asset-icon"><i.icon size={19} /></span><div><b>{i.name}</b><small>{i.sub}</small></div></td><td>{privacy ? "••" : `${money(i.units, 2)} ${i.unit}`}</td><td>¥{show(i.price, i.unit === "克" ? 2 : 4)}</td><td>¥{show(i.cost)}</td><td>¥{show(i.value)}</td><td className={i.value >= i.cost ? "up" : "down"}>{i.value >= i.cost ? "+" : "−"}¥{show(Math.abs(i.value - i.cost))}</td></tr>)}{portfolio.values.rows.filter(r => r.position.units > 0).map(({position: p, quote, price, value, pnl}) => <tr key={p.symbol}><td><a href={"#watchlist/" + p.symbol}>{p.name}</a><small>{p.symbol} · {quote?.date || (price ? "手动估值" : "待补价格")}</small></td><td>{show(p.units, 4)} {p.kind === "stock" ? "股" : "份"}</td><td>{price === null ? "待补" : p.currency + " " + show(price, 4)}</td><td>{p.cost === null ? "待补" : p.currency + " " + show(p.cost, 2)}</td><td>{value === null ? "待补" : "¥" + show(value, 2)}</td><td>{pnl === null ? "待补" : "¥" + show(pnl, 2)}</td></tr>)}</tbody></table></div><p className="footnote">浮动盈亏 = 参考市值 − 剩余持仓成本。不含未来卖出费用、未录入的已实现收益，不是当前可赎回金额。</p>{profile.useGoldQuote && !goldPrice && <p className="warning-box">金价或汇率缺失、过期或不同步，已回退手动黄金报价 ¥{show(profile.goldPrice, 2)}/克，请核对。</p>}{profile.useFundNav && !navOkay && <p className="warning-box">基金净值缺失或超过10个自然日，已回退手动净值，请核对公告。</p>}</section><HoldingsScenario profile={profile} balances={c} privacy={privacy} learn={learn} edit={() => setEditing(true)} /><div className="two-column">{allocation()}{action()}</div>{fund()}</>}
  {view === "learn" && <>
    <h1 className="visually-hidden">理财知识</h1>
    <Suspense fallback={<p className="panel">正在打开知识库…</p>}>
      <LearningCenter key={store.user?.id || "guest"} owner={store.user?.id || "guest"}
        profile={profile} balances={c} privacy={privacy || store.phase === "starting"}
        topic={lesson} selectTopic={selectLesson} plan={() => go("plan")} />
    </Suspense>
    <div className="watch-entry"><a href="#research">把教材公式用到自己的股票和基金 →</a><span>估值情景、折溢价、历史波动与回撤</span></div>
  </>}
  {(assistantOpened || assistantActive) && <Suspense fallback={<p className="panel">正在打开助手…</p>}><AIWorkbench active={assistantActive} accountMode={view === "account"} openAssistant={() => go("assistant")} profile={profile} balances={c} privacy={privacy} showAmounts={() => setPrivacy(false)} /></Suspense>}
  {view === "settings" && <section className="panel ai-settings-entry"><div className="panel-heading"><h2><Sparkles size={18} />AI 连接与保存</h2><button className="button secondary" onClick={() => go("assistant")}>打开 AI 助手</button></div><p>管理 DeepSeek Key、查看助手上下文，保存补充背景、问题草稿与最近对话。Key 与资金档案分开保存。</p></section>}
  {view === "settings" && <div className="two-column"><section className="panel"><div className="panel-heading"><h2>我的数据</h2><ShieldCheck size={18} /></div><div className="settings-block"><h3>独立备份与迁移</h3><p>已登录账号可将资产保存到云数据库；未登录时仅保留浏览器副本。导出档案可另存一份长期备份，导入后会按当前登录状态保存。</p><div className="settings-buttons"><button className="button secondary" onClick={exportData}><Download size={16} />导出档案</button><button className="button secondary" onClick={() => importRef.current?.click()}><FileText size={16} />导入档案</button></div><input className="visually-hidden" ref={importRef} type="file" accept=".json,application/json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { if (f.size > 1000000) throw Error(); const raw = JSON.parse(await f.text()); if (!raw || typeof raw.cash !== "number" || typeof raw.goldGrams !== "number" || typeof raw.fundUnits !== "number") throw Error(); await save(personalProfile(raw)); } catch { setToast("请选择青览导出的有效资金档案。"); } e.target.value = ""; }} /></div><div className="settings-block"><h3>示例与个人档案</h3><p>临时查看示例，不覆盖已保存档案。保存编辑后才替换。</p><div className="settings-buttons"><button className="button secondary" onClick={() => { store.showDemo(); go("overview"); }}>查看示例</button><button className="button secondary" disabled={!store.saved} onClick={() => { store.restoreSaved(); go("overview"); }}>恢复我的档案</button></div></div><div className="settings-block"><h3>金额隐私</h3><p>隐藏总览、持仓和测算金额，适合共享屏幕时使用。</p><button className="button secondary" onClick={() => setPrivacy(!privacy)}>{privacy ? <Eye size={16} /> : <EyeOff size={16} />}{privacy ? "显示金额" : "隐藏金额"}</button></div></section><section className="panel"><div className="panel-heading"><h2>数据与计算边界</h2><button className="text-button" onClick={() => setDetails(true)}>数据状态</button></div>{[{ name: "即时行情", text: "东方财富提供国际现货黄金和美元指数，美元人民币汇率由定时采集补充。显示各自供应商时间，实际延迟未知。" }, { name: "日线与基金净值", text: "纳指 100 采用 Nasdaq 在 FRED 发布的日收盘值，按美国交易日比较。东方财富提供 COMEX 连续期货和 019442 已公布净值。" }, { name: "刷新与数据缺失", text: "页面前台每60秒尝试获取公开行情；基金净值与备用行情由 GitHub Actions 定时更新。失败时标明快照，不作为即时价格触发。" }, { name: "计算模型", text: "配置比例与压力跌幅是显式假设，不使用承诺年化收益。只计算已录入资产，不是完整家庭资产负债表。" }, { name: "行情服务", text: "第三方公开报价的观察版本，不保证交易级时效；后续可替换授权实时数据源。" }].map(i => <div className="settings-block" key={i.name}><h3>{i.name}</h3><p>{i.text}</p></div>)}<a className="text-button source-link" href="https://www.sge.com.cn/sjzx/rzxxs/1000000010" target="_blank" rel="noreferrer">上金所行情产品说明<ArrowUpRight size={15} /></a></section></div>}
  <footer className="page-footer"><span><Leaf size={14} />青览 · 让每一笔钱有安排</span><span>数据有时差，投资有波动。规划供你评估与决策。</span><button onClick={() => setDetails(true)}>数据来源与计算说明</button></footer></main></div>
  {editing && <Editor profile={profile} save={p => save(p, editing)} close={() => setEditing(false)} />}
  {details && <Modal title="行情状态与数据来源" close={() => setDetails(false)}><p className="form-help">获取时间不是报价时间，净值日期不是今天的成交价格。</p><div className="data-detail-list">{market?.quotes.map(q => <div key={q.id}><div><b>{q.name}</b><small>{q.id === "nasdaq" ? <a href={NASDAQ_SOURCE_URL} target="_blank" rel="noreferrer">{q.source} ↗</a> : `${q.source} · ${time(q.asOf)}（北京时间）`}</small></div><Badge tone={quoteFresh(q.asOf, now) && market.mode !== "snapshot" && !networkError ? "green" : "gold"}>{q.id === "nasdaq" ? "日收盘" : market.mode === "snapshot" ? "历史快照" : quoteFresh(q.asOf, now) && !networkError ? "15分钟内报价" : "过期 / 休市 / 时间未明"}</Badge></div>)}{!market?.quotes.length && <p>暂无可用报价。</p>}<div><div><b>基金净值 · 019442</b><small>净值所属日 {market?.fund?.date || "暂无"}</small></div><Badge>已公布净值</Badge></div></div><p className="form-help space-top">黄金折算要求两项报价均在15分钟内且时间差不超过5分钟，并且在线连接成功。否则回退手动估值，刷新不等于即时成交价。</p>{market?.errors.map((e, i) => <p key={i} className="warning-box">{e}</p>)}{networkError && <p className="warning-box">{networkError}</p>}<div className="modal-actions"><button className="button secondary" onClick={() => { setDetails(false); go("settings"); }}>查看计算说明</button><button className="button primary" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} className={loading ? "spinning" : ""} />重新获取</button></div></Modal>}
  {notices && <Modal title="我的提醒" close={() => setNotices(false)}><p className="form-help">按已录入数据生成，页面关闭后不推送。</p><div className="notice-list"><div><ShieldCheck size={20} /><div><b>{c.reserveGap ? "现金预留存在缺口" : "核对应急金是否真实到位"}</b><p>{c.reserveGap ? `还差 ¥${show(c.reserveGap)}，优先用结余补齐。` : `按 ${profile.emergencyMonths} 个月支出预留 ¥${show(c.emergency)}。`}</p></div></div>{profile.mode === "demo" && <div><Wallet size={20} /><div><b>目前是示例模式</b><p>填写真实资产后，再评估资金安排。</p></div></div>}{market?.fund && <div><TrendingUp size={20} /><div><b>基金申购状态</b><p>019442：{market.fund.buyStatus}，具体限额以平台公告为准。</p></div></div>}<div><Activity size={20} /><div><b>宏观事件待接入</b><p>没有新闻自动归因，当前展示行情线索与传导机制。</p></div></div></div></Modal>}
  {toast && <div className="toast" role="status"><CheckCircle2 size={18} />{toast}</div>}</div>;
}
