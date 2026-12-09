import { useState } from "react";
import { byId } from "@/lib/reading-guide";
import type { Reading, Readings } from "@/lib/research-readings";
import "../research-updates.css";

const beijing = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
});
const checked = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", dateStyle: "medium", timeStyle: "short",
});

export function matchingReadings(items: Reading[], input: string) {
  const words = input.trim().toLowerCase().split(/\s+/);
  return items.filter(item => {
    const lesson = byId.get(item.lessonId);
    const text = [item.source, item.title, item.guide, lesson?.title, ...(lesson?.keywords || [])].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
}

type Learn = (id: string) => void;

export function ReadingItem({ item, learn, compact }: { item: Reading; learn?: Learn; compact?: boolean }) {
  const lesson = byId.get(item.lessonId);
  return <article className="publication">
    <small>{item.source} · {beijing.format(new Date(item.publishedAt))} 发布</small>
    <a href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a>
    {!compact && <p><b>阅读问题</b>　{item.guide}</p>}
    {learn && lesson && <button className="text-button" onClick={() => learn(lesson.id)}>{lesson.title} →</button>}
  </article>;
}

export function ReadingLinks({ items, learn }: { items: Reading[]; learn?: Learn }) {
  if (!items.length) return null;
  return <section className="related-publications">
    <h3>相关研究与政策原文</h3>
    {items.map(item => <ReadingItem key={item.url} item={item} learn={learn}/>)}
  </section>;
}

export function ResearchLibrary({ snapshot, error, learn }: {
  snapshot: Readings | null; error: boolean; learn: Learn;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [limit, setLimit] = useState(10);
  if (!snapshot) return <p role="status">{error ? "研究资料读取失败，请稍后刷新。" : "正在读取研究资料…"}</p>;
  const matches = matchingReadings(snapshot.items.filter(item => !source || item.source === source), query);
  return <section className="panel research-library" aria-label="研究更新">
    <h2>研究与政策原文</h2>
    <p>每天检索公开资料，按主题配上阅读问题和课程。最近检索于北京时间 {checked.format(new Date(snapshot.checkedAt))}。</p>
    {error && <p role="status">刷新失败，正在显示上次读取的资料。</p>}
    <details><summary>查看各来源采集情况</summary>
      {snapshot.sources.map(row => <p key={row.source}>{row.source} · {row.status === "ok" ? "已检查" : "本次未取到"}
        {row.lastSuccessAt && " · 最近成功 " + checked.format(new Date(row.lastSuccessAt))}</p>)}
    </details>
    <div className="publication-filters">
      <input type="search" aria-label="筛选研究资料" placeholder="输入主题、机构或标题" value={query} maxLength={160}
        onChange={e => { setQuery(e.target.value); setLimit(10); }}/>
      <select aria-label="按来源筛选" value={source} onChange={e => { setSource(e.target.value); setLimit(10); }}>
        <option value="">全部来源</option>
        {snapshot.sources.map(row => <option key={row.source} value={row.source}>{row.source}</option>)}
      </select>
      <span aria-live="polite">{matches.length} 篇</span>
    </div>
    {matches.slice(0, limit).map((item, index) => <ReadingItem key={item.url} item={item} learn={learn}
      compact={matches[index - 1]?.guide === item.guide}/>)}
    {!matches.length && <p>暂无匹配资料，试试其他关键词或来源。</p>}
    {matches.length > limit && <button className="button secondary" onClick={() => setLimit(limit + 10)}>再看 10 篇</button>}
  </section>;
}
