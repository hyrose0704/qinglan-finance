import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronRight, Download, NotebookPen } from "lucide-react";
import { levelOf } from "@/lib/curriculum";
import { byId } from "@/lib/reading-guide";
import { stages, stageProgress, studyProgress } from "@/lib/study-map";
import "../study-map.css";

type Stage = typeof stages[number];
type Progress = Record<string, number>;
type Notes = Record<string, string>;
type Learn = (id: string) => void;

export function useNotebook(owner: string) {
  const prefix = "qinglan-study-notes-v1:" + owner + ":";
  const warning = "浏览器无法保存全部笔记，请先下载备份。";
  const [state, setState] = useState(() => {
    const record: Notes = {};
    try {
      for (const stage of stages) record[stage.id] = localStorage.getItem(prefix + stage.id) || "";
      return { record, error: "" };
    } catch { return { record, error: warning }; }
  });
  // Keep independently edited stages in separate tabs from overwriting one another.
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (!event.key?.startsWith(prefix)) return;
      const id = event.key.slice(prefix.length);
      setState(old => ({ ...old, record: { ...old.record, [id]: event.newValue || "" } }));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [prefix]);
  function save(id: string, text: string) {
    let error = "";
    try { localStorage.setItem(prefix + id, text); }
    catch { error = warning; }
    setState(old => ({ record: { ...old.record, [id]: text }, error: error || old.error }));
  }
  return { ...state, save };
}

function exportNotes(notes: Notes, progress: Progress) {
  const lines = ["# 我的投资知识框架", ""];
  for (const stage of stages) {
    lines.push("## " + stage.title, "", stage.goal, "", stage.practice, "", "### 我的笔记", "", notes[stage.id] || "待填写", "", "### 课程", "");
    for (const id of stage.ids) {
      const lesson = byId.get(id)!;
      const mark = progress[id] === lesson.answer ? "x" : " ";
      lines.push("- [" + mark + "] [" + lesson.title + "](https://hyrose0704.github.io/qinglan-finance/#learn/" + id + ")");
    }
    lines.push("");
  }
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "青览-我的投资知识框架.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

interface PracticeProps {
  stage: Stage;
  notebook: ReturnType<typeof useNotebook>;
  privacy: boolean;
  progress: Progress;
}

export function Practice({ stage, notebook, privacy, progress }: PracticeProps) {
  return <section className="stage-practice">
    <h3><NotebookPen size={18}/>把这一阶段写进我的投资框架</h3>
    <p>{stage.practice}</p>
    {privacy ? <small>已隐藏个人笔记。</small> : <>
      <label htmlFor="stage-notes">我的笔记</label>
        <textarea id="stage-notes" rows={5} value={notebook.record[stage.id] || ""}
          placeholder="我观察到了什么？依据是什么？什么情况会让我修改判断？"
          onChange={event => notebook.save(stage.id, event.target.value)}/>
      {notebook.error ? <p role="alert">{notebook.error}</p> :
        <small>输入后自动保存在当前浏览器。下载文件包含全部阶段的笔记、课程链接和答题进度。</small>}
      <button type="button" className="text-button" onClick={() => exportNotes(notebook.record, progress)}>
        <Download size={16}/>下载我的投资框架（Markdown）
      </button>
    </>}
  </section>;
}

export function MapIntro({ learn, progress, stage }: { learn: Learn; progress: Progress; stage: Stage }) {
  const { completed, total, nextId } = studyProgress(progress);
  const done = completed === total;
  const active = stageProgress(stage.ids, progress);
  const resume = active.completed < active.total ? active.nextId : nextId;
  return <section className="map-intro">
    <div>
      <h2>我的投资知识地图</h2>
      <p>从能投入多少钱开始，学会读行情、研究公司、估算价值，最后写下自己的配置和复盘规则。</p>
      <div className="map-meter"><progress value={completed} max={total} aria-label="答题进度"/>{completed} / {total} 课已答对</div>
      <div className="map-start">
        <button className="button primary" onClick={() => learn(resume)}>{done ? "从头复习" : resume === stages[0].ids[0] ? "从第一课开始" : "继续学习"}<ArrowRight size={16}/></button>
        <button className="text-button" onClick={() => learn("stock-ownership")}>从股票入门</button>
      </div>
      {!done && resume !== stages[0].ids[0] && <p>下一课 · {byId.get(resume)?.title}</p>}
    </div>
    <button className="map-demo" onClick={() => learn("candle-basics")}>
      <span className="demo-candle" aria-hidden="true"><i/><b/></span>
      <span><small>动手读 K 线 · 假设行情</small><strong>为什么收了阴线，股价却涨了 4%？</strong>
        <span>昨天收 10 元，今天开 10.80 元、收 10.40 元。拖动收盘价看看。 <ArrowRight size={15}/></span>
      </span>
    </button>
  </section>;
}

interface MapProps extends PracticeProps {
  choose: (id: string) => void;
  learn: Learn;
}

export function StudyMap({ stage, choose, learn, ...props }: MapProps) {
  const { progress } = props;
  const [expanded, setExpanded] = useState(true);
  const index = stages.indexOf(stage);
  const status = stageProgress(stage.ids, progress);
  const minutes = stage.ids.reduce((sum, id) => sum + byId.get(id)!.minutes, 0);
  function goStage(id: string) {
    choose(id);
    setExpanded(false);
    requestAnimationFrame(() => document.getElementById("study-stages")?.scrollIntoView({ block: "start" }));
  }
  return <section id="study-stages" className="study-stages" aria-label="按阶段学习">
    <button className="stage-picker" aria-expanded={expanded} aria-controls="stage-list" onClick={() => setExpanded(!expanded)}>
      {expanded ? "收起学习顺序" : "选择学习阶段"} · 共 {stages.length} 个阶段
    </button>
    <nav id="stage-list" aria-label="学习阶段" className={expanded ? "expanded" : ""}>
      <h2>学习顺序</h2>
      {stages.map((item, i) => {
        const result = stageProgress(item.ids, progress);
        return <button key={item.id} aria-current={stage === item ? "step" : undefined} onClick={() => goStage(item.id)}>
          <span>{i + 1}</span>{item.title}<small>{result.completed}/{result.total}</small>
        </button>;
      })}
    </nav>
    <article className="panel stage-detail">
      <small>第 {index + 1} / {stages.length} 阶段　·　约 {minutes} 分钟　·　答对 {status.completed} / {status.total} 课</small>
      <h2>{stage.title}</h2>
      <p>{stage.goal}</p>
      <ol>{stage.ids.map(id => {
        const lesson = byId.get(id)!;
        const passed = progress[id] === lesson.answer;
        return <li key={id}><button onClick={() => learn(id)}>
          <span><small>{levelOf(lesson)} · {lesson.minutes} 分钟{passed ? " · 已答对" : id === status.nextId ? " · 从这里继续" : ""}</small>{lesson.title}</span>
          {passed ? <CheckCircle2 size={20}/> : <ChevronRight size={19}/>}
        </button></li>;
      })}</ol>
      <Practice {...props} stage={stage}/>
      <div className="stage-navigation">
        {index > 0 && <button className="text-button" onClick={() => goStage(stages[index - 1].id)}>上一阶段</button>}
        {index < stages.length - 1 && <button className="text-button" onClick={() => goStage(stages[index + 1].id)}>下一阶段 · {stages[index + 1].title} →</button>}
      </div>
    </article>
  </section>;
}
