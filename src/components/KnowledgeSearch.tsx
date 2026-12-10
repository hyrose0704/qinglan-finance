import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { searchKnowledge } from "@/lib/knowledge-search";
import type { Reading } from "@/lib/research-readings";
import { matchingReadings, ReadingLinks } from "./ResearchLibrary";

const QUESTIONS = ["K 线怎么看", "股票入门", "市盈率", "黄金溢价", "纳指跟踪误差", "股东盈余"];

export function KnowledgeSearch({ learn, updates, compact }: { learn: (topic: string) => void; updates: Reading[]; compact: boolean }) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [limit,setLimit] = useState(4);
  const results = useMemo(() => searchKnowledge(query, Infinity), [query]);
  const related = matchingReadings(updates, query).slice(0, 4);
  function search(value: string) { setInput(value); setQuery(value.trim()); setLimit(4); }
  return <section className={compact ? "panel knowledge-search map-search" : "panel knowledge-search"}>
    {!compact && <div className="panel-heading"><h2><Search size={20} />搜索课程、案例和研究</h2></div>}
    <form className="knowledge-search-form" onSubmit={e => { e.preventDefault(); search(input); }}>
      <label className="visually-hidden" htmlFor="knowledge-query">搜索金融知识</label>
      <input id="knowledge-query" type="search" value={input} maxLength={160}
        placeholder="搜 K 线、股票、书名或你的问题" onChange={e => { setInput(e.target.value); if (!e.target.value.trim()) setQuery(""); }} />
      <button className="button primary" type="submit" disabled={input.trim().length < 2}>查找解释</button>
    </form>
    {(!compact || query) && <div className="question-suggestions">{QUESTIONS.map(question => <button key={question} onClick={() => search(question)}>{question}</button>)}</div>}
    {query && <div className="knowledge-results" aria-live="polite">
      <ReadingLinks items={related} learn={learn}/>
      <p>{results.length ? `相关课程 · ${results.length} 条` : related.length ? "暂无匹配课程。" : "未找到匹配内容。试试“现金流”“毛利率”或“集中度”。"}</p>
      {results.slice(0,limit).map(result => <article key={result.lessonId}><h3>{result.heading}</h3><p>{result.text}</p>
        <div><button className="text-button" onClick={() => learn(result.lessonId)}>学习：{result.lessonTitle}</button>
          <a href={result.source.url} target="_blank" rel="noreferrer">课程来源 ↗</a>
          {result.reading && <a href={result.reading.url} target="_blank" rel="noreferrer">{result.reading.title} ↗</a>}</div>
      </article>)}
      {results.length > limit && <button className="button secondary" onClick={() => setLimit(limit+6)}>更多匹配课程</button>}
      <button className="text-button" onClick={() => search("")}>清除搜索</button>
    </div>}
    {!compact && <small>在本机检索课程、案例、书目和资料标题。打开课程可查看完整推导和来源。</small>}
  </section>;
}
