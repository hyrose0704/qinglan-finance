import { useMemo } from "react";
import { briefInsights, type Insight } from "@/lib/brief-insights";
import { afterReview } from "@/lib/brief-followup";
import { matchBriefReadings } from "@/lib/brief-reading";
import { interpretMorningEdition, type BriefInterpretation } from "@/lib/brief-interpretation";
import { readReadings, type Reading } from "@/lib/research-readings";
import { byId } from "@/lib/reading-guide";
import { securityInsights, type SecurityNews } from "@/lib/security-news";
import { EMPTY_PROFILE, type Profile } from "@/lib/finance";
import { signedChange, type MorningEdition } from "@/lib/morning-brief";
import type { Market } from "@/lib/market";
import type { Portfolio } from "./usePortfolio";
import { useMarketSnapshot } from "./useMarketSnapshot";
import { ReadingItem } from "./ResearchLibrary";
import "../brief-analysis.css";

interface Props {
  edition: MorningEdition;
  editions: MorningEdition[];
  profile: Profile | null;
  portfolio: Portfolio;
  market: Market | null;
  latest: boolean;
  securityNews: SecurityNews | null;
}

function AnalysisCard({ card, news, reading, expanded, evidence }: {
  card: Insight; news?: BriefInterpretation; reading?: Reading; expanded: boolean;
  evidence?: ReturnType<typeof securityInsights>;
}) {
  const lesson = byId.get(card.lessonId);
  const practice = card.practiceLessonId && byId.get(card.practiceLessonId);
  const event = evidence?.evidence[0];
  const sources = new Map([...card.sources, ...(news?.sources || [])].map(source => [source.url, source.title]));
  return <details className="analysis-card" open={expanded}>
    <summary><strong>{card.title}</strong><span>{card.observation}</span></summary>
    <p>{card.reason}</p>
    {news && <p><b>本期线索</b>　{news.possibleReason}</p>}
    {evidence && <p><b>消息核对</b>　{evidence.summary}</p>}
    {event && <p>{event.scope} · {event.timing} · {event.source}　
      <a href={event.url} target="_blank" rel="noreferrer">{event.title} ↗</a><br/>{event.analysis}</p>}
    <p className="analysis-watch"><b>下一步核对</b>　{card.watch} {news?.watch}</p>
    {news && <p>{news.counterEvidence}</p>}
    {!!sources.size && <div className="brief-source-links">{[...sources].map(([url, title]) =>
      <a key={url} href={url} target="_blank" rel="noreferrer">{title} ↗</a>)}</div>}
    {lesson && <details className="analysis-method">
      <summary>查看计算思路 · {lesson.title}</summary>
      <p>{lesson.sections[0].text}</p>
      <p><b>自己核对</b>　{lesson.task}</p>
      <a href={"#learn/" + lesson.id}>打开课程与练习 →</a>
      {practice && <p><a href={"#learn/" + practice.id}>接着试算 · {practice.title} →</a></p>}
    </details>}
    {reading && <aside className="analysis-background">
      <b>相关研究背景</b>
      <ReadingItem item={reading}/>
      <a href={"#learn/" + reading.lessonId}>{byId.get(reading.lessonId)?.title || "阅读相关课程"} →</a>
    </aside>}
  </details>;
}

const price = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 6 });
const amount = new Intl.NumberFormat("zh-CN", { signDisplay: "exceptZero", maximumFractionDigits: 2 });

function LaterQuotes({ edition, profile, market, portfolio }: Props) {
  const rows = afterReview(edition, market, profile, portfolio.items, Date.now());
  if (!rows.length) return null;
  return <section className="later-quotes" aria-label="复盘日之后的行情">
    <h4>复盘日之后的行情</h4>
    <p>以下变化单独对比 {edition.reviewDate} 的收盘价或净值，按当前数量和原币估算。各市场更新日期见下表。</p>
    {rows.map((row, index) => <div key={index}>
      <a href={row.url} target="_blank" rel="noreferrer">{row.label} ↗</a>
      <span>{row.date}　{price.format(row.price)} {row.unit}</span>
      <strong>{row.change === null ? "缺少复盘日价格" : signedChange(row.change)}
        {row.amount !== null && "　约 " + amount.format(row.amount) + (row.currency === "USD" ? " 美元" : " 元")}</strong>
    </div>)}
  </section>;
}

export default function BriefAnalysis(props: Props) {
  const { edition, editions, profile, portfolio, latest, securityNews } = props;
  const { items, directory, fx } = portfolio;
  const { snapshot, error } = useMarketSnapshot("readings.json", readReadings);
  const cards = useMemo(() => briefInsights(profile || EMPTY_PROFILE, edition, items, directory, fx, editions)
    .filter(card => !card.private || profile), [profile, edition, editions, items, directory, fx]);
  const news = interpretMorningEdition(edition);
  const matched = matchBriefReadings(snapshot, edition, cards);
  const personal = cards.filter(card => card.private);
  return <section className="brief-analysis" aria-label="持仓与市场分析">
    <h3>{profile?.mode === "demo" ? "演示持仓与市场分析" : "持仓与市场分析"}</h3>
    {personal.map((card, i) => {
      const subject = card.symbol && (items.get(card.symbol) || profile?.positions?.find(p => p.symbol === card.symbol));
      const evidence = subject ? securityInsights(subject, edition, securityNews) : undefined;
      return <AnalysisCard key={card.symbol || card.title} card={card} reading={matched.get(card)}
        evidence={evidence} expanded={i === 0}/>;
    })}
    <div className="analysis-markets">
      {cards.filter(card => !card.private).map(card => <AnalysisCard key={card.title} card={card} expanded
        news={news.find(item => item.asset === card.asset)} reading={matched.get(card)}/>)}
    </div>
    <footer>
      <span>{matched.size ? "按主题配读近 90 天的研究，限本期 9 点前已发布并收录的资料。" :
        error ? "研究资料刷新失败。" : snapshot ? "本期截止前暂无匹配的近期研究。" : "正在核对研究资料…"}</span>
      <a href="#learn/updates">查看研究更新 →</a>
    </footer>
    {latest && <LaterQuotes {...props}/>}
  </section>;
}
