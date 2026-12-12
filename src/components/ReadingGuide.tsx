import { useState } from "react";
import { ArrowUpRight, BookOpen, CheckCircle2 } from "lucide-react";
import { levelOf } from "@/lib/curriculum";
import { books, bookSource, byId, paths } from "@/lib/reading-guide";
import "../reading-guide.css";

type Props = { progress: Record<string,number>; learn:(id:string)=>void };

function Steps({ids,progress,learn}: Props & {ids:string[]}) {
  return <ol className="reading-steps">{ids.map((id,i) => {
    const lesson = byId.get(id)!;
    const passed = progress[id] === lesson.answer;
    return <li key={id}><button onClick={() => learn(id)}>
      <span>{passed ? <CheckCircle2 size={18} aria-label="已答对"/> : String(i+1).padStart(2,"0")}</span>
      <span>{lesson.title}<small>{levelOf(lesson)} · {lesson.minutes} 分钟{passed && " · 已答对"}</small></span>
    </button></li>;
  })}</ol>;
}

export function ReadingPaths({progress,learn}:Props) {
  return <section aria-label="按问题学习">
    <p className="guide-intro">按你现在想解决的问题选一条路线。每条路线跨越几个主题，答题进度与课程目录共用。</p>
    <div className="reading-grid">{paths.map(path => {
      const left = path.ids.filter(id => progress[id] !== byId.get(id)!.answer);
      const minutes = path.ids.reduce((n,id) => n + byId.get(id)!.minutes,0);
      return <article className="panel reading-card" key={path.title}>
        <small>已完成 {path.ids.length-left.length} / {path.ids.length} 课 · 共约 {minutes} 分钟</small>
        <h3>{path.title}</h3><p>{path.goal}</p>
        <button className="button primary" onClick={() => learn(left[0] || path.ids[0])}>
          {left.length === path.ids.length ? "开始这条路线" : left.length ? "继续未完成的课" : "从头复习"}
        </button>
        <details><summary>查看学习顺序</summary><Steps ids={path.ids} progress={progress} learn={learn}/></details>
      </article>;
    })}</div>
  </section>;
}

export function Bookshelf({progress,learn}:Props) {
  const [filter,setFilter] = useState("");
  const key = (s:string) => s.toLowerCase().replace(/[\s·，、《》]/g,"");
  const list = books.filter(book => key([book.title,book.author,book.aliases,book.guide,book.access].join(" ")).includes(key(filter)));
  return <section aria-label="经典书架">
    <p className="guide-intro">从一本书进入相关课程。导读和练习由青览编写。标为书目或目录的链接只介绍书籍，配套课程另列公开原文、研究或数据。不同译本可按作者和英文名查找。本轮整理于 2026 年 12 月 12 日。</p>
    <div className="book-filter"><input aria-label="筛选书架" type="search" value={filter} placeholder="筛选作者、书名或主题" onChange={e => setFilter(e.target.value)} />
      <span aria-live="polite">{list.length} / {books.length} 项</span></div>
    <div className="reading-grid">{list.map(book => {
      const source = bookSource(book);
      return <article className="panel reading-card" key={book.title}>
        <small><BookOpen size={15}/>{book.author}</small>
        <h3>{book.title}</h3><p>{book.guide}</p>
        <a href={source.url} target="_blank" rel="noreferrer" title={source.title}>{book.access} <ArrowUpRight size={15}/></a>
        <Steps ids={book.ids} progress={progress} learn={learn}/>
      </article>;
    })}</div>
    {!list.length && <p>没有匹配的书目。试试作者姓氏，或用上方搜索查找全部课程。</p>}
  </section>;
}

export function ContinueReading({id,progress,learn}:Props & {id:string}) {
  const routes = paths.filter(path => path.ids.includes(id));
  const shelf = books.filter(book => book.ids.includes(id));
  if (!routes.length && !shelf.length) return null;
  return <div className="continue-reading">
    {!!routes.length && <h3>沿着问题继续学</h3>}
    {routes.map(path => {
      const next = path.ids[path.ids.indexOf(id)+1];
      return <div key={path.title}><small>{path.title} · 第 {path.ids.indexOf(id)+1} / {path.ids.length} 课</small>
        {next ? <button className="text-button" onClick={() => learn(next)}>下一节　{byId.get(next)!.title}{progress[next] === byId.get(next)!.answer && "（已答对）"}</button>
          : <button className="text-button" onClick={() => learn("paths")}>已到路线末尾，查看其他路线 →</button>}</div>;
    })}
    {!!shelf.length && <p>书架关联　{shelf.map(b=>b.title).join("、")}　<button className="text-button" onClick={()=>learn("books")}>去书架 →</button></p>}
  </div>;
}
