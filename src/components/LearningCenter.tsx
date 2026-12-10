import { useEffect, useRef, useState } from "react";
import { BookOpen, CheckCircle2, FlaskConical, GraduationCap } from "lucide-react";
import { compoundScenario, learningStress, qdiiScenario, recoveryReturn } from "@/lib/allocation";
import { LESSONS, TRACKS, levelOf, readLearningProgress, type ResearchLesson, type Track } from "@/lib/curriculum";
import { money, type Profile, type calculate } from "@/lib/finance";
import { useLocalRecord } from "./useLocalRecord";
import { KnowledgeSearch } from "./KnowledgeSearch";
import { EquityScenarioLab } from "./EquityScenarioLab";
import { books, paths, readings, sourceCount } from "@/lib/reading-guide";
import { Bookshelf, ReadingPaths, ContinueReading } from "./ReadingGuide";
import { LessonExperiment } from "./LessonExperiment";
import { CandleLab } from "./CandleLab";
import { MapIntro, Practice, StudyMap, useNotebook } from "./StudyMap";
import { stages, studyOrder, studyProgress } from "@/lib/study-map";
import { ResearchLibrary, ReadingLinks } from "./ResearchLibrary";
import { readReadings } from "@/lib/research-readings";
import { useMarketSnapshot } from "./useMarketSnapshot";
import "../research-learning.css";

interface Props {
  owner: string;
  profile: Profile;
  balances: ReturnType<typeof calculate>;
  privacy: boolean;
  topic: string;
  selectTopic: (topic: string) => void;
  plan: () => void;
}

function LearningLab() {
  const [tab, setTab] = useState<"fees" | "qdii" | "loss">("fees");
  const [principal, setPrincipal] = useState(10000), [monthly, setMonthly] = useState(500);
  const [years, setYears] = useState(10), [rate, setRate] = useState(4), [fee, setFee] = useState(1);
  const [asset, setAsset] = useState(10), [currency, setCurrency] = useState(-5), [loss, setLoss] = useState(20);
  const noFee = compoundScenario(principal, monthly, rate, 0, years);
  const withFee = compoundScenario(principal, monthly, rate, fee, years);
  const currencyResult = qdiiScenario(asset, currency);
  const range = (label: string, value: number, min: number, max: number, step: number, change: (n: number) => void, unit = "%") =>
    <label className="range-field"><span>{label}<b>{money(value, step < 1 ? 1 : 0)}{unit}</b></span>
      <input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e => change(Number(e.target.value))} /></label>;

  return <section className="panel learning-lab">
    <div className="panel-heading"><h2><FlaskConical size={20} />动手算，比记结论更清楚</h2><span className="badge">纯假设实验</span></div>
    <div className="segmented lab-tabs" role="group" aria-label="选择计算实验">
      <button className={tab === "fees" ? "active" : ""} aria-pressed={tab === "fees"} onClick={() => setTab("fees")}>复利与费用</button>
      <button className={tab === "qdii" ? "active" : ""} aria-pressed={tab === "qdii"} onClick={() => setTab("qdii")}>QDII与汇率</button>
      <button className={tab === "loss" ? "active" : ""} aria-pressed={tab === "loss"} onClick={() => setTab("loss")}>亏损与回本</button>
    </div>
    {tab === "fees" && <div className="lab-content"><div>
      {range("实验初始金额", principal, 0, 100000, 1000, setPrincipal, "元")}
      {range("实验每月月底投入", monthly, 0, 5000, 100, setMonthly, "元")}
      {range("实验持有年数", years, 1, 30, 1, setYears, "年")}
      {range("假设年收益率", rate, -20, 20, 1, setRate)}
      {range("假设年度持续费用", fee, 0, 3, 0.1, setFee)}
    </div><div className="lab-results" aria-live="polite"><div><span>累计投入本金</span><strong>¥{money(withFee.contributed)}</strong></div>
      <div><span>无持续费用的假设终值</span><strong>¥{money(noFee.value)}</strong></div>
      <div><span>含持续费用的假设终值</span><strong>¥{money(withFee.value)}</strong></div>
      <p>费用造成的假设差额 <b>¥{money(noFee.value - withFee.value)}</b>。</p>
      <p>按恒定年收益、年末等效费用换算月收益，月底投入。不含申赎费、税费、通胀和收益顺序变化。可以把收益调成0或负值，观察本金也会减少。</p>
    </div></div>}
    {tab === "qdii" && <div className="lab-content"><div>
      {range("假设海外资产涨跌", asset, -50, 50, 1, setAsset)}
      {range("假设外币兑人民币涨跌", currency, -20, 20, 1, setCurrency)}
      <p className="planner-help">外币兑人民币下降表示同样的外币换得更少人民币。此处假设没有汇率对冲。</p>
    </div><div className="lab-results" aria-live="polite"><div><span>人民币口径假设收益</span><strong>{currencyResult >= 0 ? "+" : ""}{currencyResult.toFixed(2)}%</strong></div>
      <p>(1 {asset >= 0 ? "+" : "−"} {Math.abs(asset)}%) × (1 {currency >= 0 ? "+" : "−"} {Math.abs(currency)}%) − 1</p>
      <p>没有计算基金费用、跟踪差异、对冲和估值时差。这个结果不是019442当日估值或实际收益。</p>
    </div></div>}
    {tab === "loss" && <div className="lab-content"><div>
      {range("假设本金下跌", loss, 0, 90, 5, setLoss)}
      <p className="planner-help">每次以100元起步。下跌后，回本所需要增长的比例以剩余金额为分母。</p>
    </div><div className="lab-results" aria-live="polite"><div><span>100元下跌后剩余</span><strong>¥{money(100 - loss)}</strong></div>
      <div><span>回本需要再上涨</span><strong>{recoveryReturn(loss).toFixed(2)}%</strong></div>
      <p>{loss} ÷ {100 - loss} × 100%。这只解释算术，不保证回本，也不假设一定会反弹。</p>
    </div></div>}
  </section>;
}

function ResearchCase({ lesson }: { lesson: ResearchLesson }) {
  const example = lesson.caseStudy;
  return <section className="research-case" aria-label="研究案例">
    <h3>{example.title}</h3>
    <dl>
      <dt>已知条件</dt><dd>{example.evidence}</dd>
      <dt>动手计算</dt><dd className="research-calculation">{example.calculation}</dd>
      <dt>如何解读</dt><dd>{example.interpretation}</dd>
      <dt>什么会改变判断</dt><dd>{example.falsifier}</dd>
    </dl>

  </section>;
}

export function LearningCenter({ owner, profile, balances, privacy, topic, selectTopic, plan }: Props) {
  const progress = useLocalRecord("qinglan-learning-v1", {} as Record<string, number>, readLearningProgress);
  const notebook = useNotebook(owner);
  const nextId = studyProgress(progress.record).nextId;
  const currentStage = stages.find(stage => stage.ids.includes(topic));
  const savedStage = useLocalRecord("qinglan-study-stage-v1:" + owner, "", value =>
    stages.find(stage => stage.id === value)?.id || "");
  const stage = currentStage || stages.find(item => item.id === savedStage.record)
    || stages.find(item => item.ids.includes(nextId)) || stages[0];
  const [selections, setSelections] = useState<Record<string, number>>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const lesson = LESSONS.find(item => item.id === topic) || LESSONS[0];
  const currentTrack = LESSONS.filter(item => item.track === lesson.track);
  const articleTitle = useRef<HTMLDivElement>(null);
  const lab = useRef<HTMLDivElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const updates = useMarketSnapshot("readings.json", readReadings);
  const guideMode = ["map", "books", "paths", "updates"].includes(topic);
  const hasLab = ["basics","company","valuation"].includes(lesson.track);
  useEffect(() => {
    if (!currentStage) return;
    if (savedStage.record !== currentStage.id) savedStage.save(currentStage.id);
    articleTitle.current?.focus({ preventScroll: true });
    articleTitle.current?.scrollIntoView({ block: "start" });
  }, [topic]);
  function openLesson(id: string) {
    selectTopic(id);
    if (id === topic && currentStage) articleTitle.current?.scrollIntoView({ block: "start" });
    if (id === "map") window.scrollTo({ top: 0 });
    else if (["books", "paths", "updates"].includes(id)) {
      requestAnimationFrame(() => guide.current?.scrollIntoView({ block: "start" }));
    }
  }
  const index = studyOrder.indexOf(lesson.id), complete = progress.record[lesson.id] === lesson.answer;
  const next = studyOrder[index + 1];
  const selected = selections[lesson.id], attempted = attempts[lesson.id];
  const passed = Object.keys(progress.record).length;
  const show = (value: number) => privacy ? "••••" : money(value);
  const context: Record<string, string> = {
    cash: `你的月结余：收入 ¥${show(profile.income)} − 生活支出 ¥${show(profile.expense)} − 每月还款 ¥${show(profile.monthlyDebt)} = ${balances.monthlyDeficit ? "缺口" : "结余"} ¥${show(balances.monthlyDeficit || balances.surplus)}。`,
    reserve: `按 ${profile.emergencyMonths} 个月计算，应急金为 ¥${show(balances.emergency)}；再预留目标和额外还款后，当前可新增投资现金为 ¥${show(balances.freeCash)}。`,
    risk: `假设股票类跌40%、黄金跌20%、稳健类跌3%、现金不变，已估值持仓损失约 ¥${show(learningStress(balances))}。你填写的承受金额为 ¥${show(profile.maxLoss)}。${balances.missingValuations ? "还有持仓待估值，实际覆盖不完整。" : ""}`,
    diversify: `已估值股票类合计 ¥${show(balances.equityAssets)}，其中019442为 ¥${show(balances.fundValue)}，自选权益持仓为 ¥${show(balances.extra.equity)}。对照基金前十大持仓与直接持股，检查同一公司或行业是否占比过高。`,
    fees: "用下面的实验室保持本金、收益假设和期限相同，只改变年费。再试一次零收益或负收益情景。",
    qdii: "去持仓页核对“净值所属日”，并用下方汇率实验室验证10%与−5%的组合效果。",
    gold: `已估值黄金类合计 ¥${show(balances.goldAssets)}，包括按克黄金 ¥${show(balances.goldValue)} 和自选黄金类持仓 ¥${show(balances.extra.gold)}。档案中按克黄金的剩余成本只对应前一项。卖出到账还需核对价差与费用。`,
    review: `当前月结余为 ¥${show(balances.surplus)}。去资金规划比较它如何先补预留、再补目标缺口，不自动卖出现有持仓。`,
    "bond-risk": `档案中近期明确用款为 ¥${show(profile.nearTerm)}。若其中有一笔必须在指定日期支付，先核对资金到账日，再看产品久期与信用风险。`,
    "real-return": "从一项未来支出出发，用当前价格换算目标。若未来的学费涨幅和通胀指数不同，采用与这项支出相匹配的假设再计算。",
  };
  function checkAnswer() {
    if (selected === undefined) return;
    setAttempts({ ...attempts, [lesson.id]: selected });
    if (selected === lesson.answer) progress.save({ ...progress.record, [lesson.id]: selected });
  }

  return <div className="learning-center">
    {topic === "map" ? <MapIntro learn={openLesson} progress={progress.record} stage={stage}/> : <section className="learning-hero"><div>
      <h2>从自己的投资问题开始读</h2><p>{Object.keys(TRACKS).length} 个主题 · {LESSONS.length} 节课 · {sourceCount} 个去重资料链接</p><p>读经典著作的思路，用案例检验判断，再对照原文。随堂题进度保存在当前浏览器。</p></div>
      <div className="course-progress"><GraduationCap size={28} /><strong>{passed}<small> / {LESSONS.length}</small></strong><span>节随堂题已答对</span></div>
    </section>}
    {progress.error && <p className="warning-box" role="status">{progress.error}</p>}
    {!guideMode && topic !== lesson.id && <p className="warning-box">未找到这节课，已打开第一课。可以按标题重新搜索。</p>}
    <div ref={guide} className="guide-tabs" role="group" aria-label="浏览知识库">
      <button aria-pressed={topic === "map"} onClick={() => openLesson("map")}>知识地图</button>
      <button aria-pressed={!guideMode} onClick={() => selectTopic(lesson.id)}>课程目录 · {LESSONS.length}</button>
      <button aria-pressed={topic === "books"} onClick={() => selectTopic("books")}>经典书架 · {books.length}</button>
      <button aria-pressed={topic === "paths"} onClick={() => selectTopic("paths")}>学习路线 · {paths.length}</button>
      <button aria-pressed={topic === "updates"} onClick={() => selectTopic("updates")}>研究更新</button>
    </div>
    <KnowledgeSearch learn={openLesson} updates={updates.snapshot?.items || []} compact={topic === "map"}/>
    {topic === "map" ? <StudyMap stage={stage} choose={savedStage.save} learn={openLesson}
      notebook={notebook} privacy={privacy} progress={progress.record}/> :
      topic === "updates" ? <ResearchLibrary {...updates} learn={openLesson}/> :
      topic === "books" ? <Bookshelf learn={openLesson} progress={progress.record}/> :
      topic === "paths" ? <ReadingPaths learn={openLesson} progress={progress.record}/> : <>
    <div className="research-tracks" role="group" aria-label="选择学习主题">
      {(Object.keys(TRACKS) as Track[]).map(track => {
        const list = LESSONS.filter(item => item.track === track);
        return <button key={track} aria-pressed={lesson.track === track} onClick={() => {
          if (lesson.track !== track) selectTopic((list.find(item => progress.record[item.id] !== item.answer) || list[0]).id);
        }}>{TRACKS[track]}<small>{list.length} 课</small></button>;
      })}
    </div>
    <div className="course-layout">
      <nav className="panel course-navigation" aria-label="学习路径">
        <div className="panel-heading"><h2>{TRACKS[lesson.track]}</h2><BookOpen size={18} /></div>
        <label className="research-course-picker">选择本主题课程
          <select value={lesson.id} onChange={event => openLesson(event.target.value)}>
            {currentTrack.map(item => <option key={item.id} value={item.id}>{item.title}{progress.record[item.id] === item.answer ? "（已完成）" : ""}</option>)}
          </select>
        </label>
        {currentTrack.map(item => <button key={item.id} aria-current={item.id === lesson.id ? "step" : undefined}
          className={item.id === lesson.id ? "active" : ""} onClick={() => openLesson(item.id)}>
          <span className={`lesson-state ${progress.record[item.id] === item.answer ? "passed" : ""}`}>
            {progress.record[item.id] === item.answer ? <CheckCircle2 size={19} /> : <BookOpen size={18} />}
          </span><span><b>{item.title}</b><small>{levelOf(item)} · 约 {item.minutes} 分钟{progress.record[item.id] === item.answer ? " · 随堂题已答对" : ""}</small></span>
        </button>)}
      </nav>
      <article className="panel lesson-content" aria-labelledby="lesson-title">
        <div className="lesson-stage" tabIndex={-1} ref={articleTitle}>
          <button className="text-button" onClick={() => openLesson("map")}>← 知识地图</button>
          {currentStage && <span>第 {stages.indexOf(stage) + 1} 阶段 · {stage.title} · 第 {stage.ids.indexOf(lesson.id) + 1} / {stage.ids.length} 课</span>}
        </div>
        <div className="lesson-label"><span className="badge">{levelOf(lesson)} · 约{lesson.minutes}分钟</span>{complete && <span className="badge green">本课随堂题已答对</span>}</div>
        <h2 id="lesson-title" tabIndex={-1}>{lesson.title}</h2><p className="lesson-goal">{lesson.goal}</p>
        {["candle-basics","candle-shadows","candle-timeframes","gaps-adjustment","volume-turnover","trend-levels","breakout-check","moving-averages"].includes(lesson.id)
          && <CandleLab key={lesson.id} lesson={lesson.id}/>}
        {lesson.sections.map(section => <section className="lesson-section" key={section.title}><h3>{section.title}</h3><p>{section.text}</p></section>)}
        {lesson.track === "basics" ? <aside className="personal-example"><strong>{profile.mode === "demo" ? "用演示资金理解" : "联系你的已录入资金"}</strong>
          <p>{context[lesson.id]}</p><button className="text-button" onClick={plan}>带着这个概念看资金规划</button></aside> : <ResearchCase lesson={lesson} />}
        <LessonExperiment key={lesson.id} id={lesson.id}/>
        <fieldset className="lesson-quiz"><legend>用一道题检查理解</legend><p>{lesson.question}</p>
          {lesson.options.map((option, optionIndex) => <label key={option}>
            <input type="radio" name={`quiz-${lesson.id}`} checked={selected === optionIndex}
              onChange={() => { setSelections({ ...selections, [lesson.id]: optionIndex }); setAttempts(previous => {
                const next = { ...previous }; delete next[lesson.id]; return next;
              }); }} /><span>{option}</span>
          </label>)}
          <button className="button primary" disabled={selected === undefined} onClick={checkAnswer}>检查答案</button>
          {attempted !== undefined && <div className={`quiz-feedback ${attempted === lesson.answer ? "correct" : "retry"}`} role="status">
            <strong>{attempted === lesson.answer ? "答对了，记住它的理由。" : "再想一下，关键在这里。"}</strong><p>{lesson.explanation}</p>
          </div>}
        </fieldset>
        <div className="lesson-task"><h3>今天做一件事</h3><p>{lesson.task}</p></div>
        {currentStage && <Practice stage={stage} notebook={notebook} privacy={privacy} progress={progress.record}/>}
        <div className="lesson-source course-sources"><span>原文、数据与延伸阅读</span>
          {readings(lesson).map(source => <div key={source.url}>
            <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
          </div>)}</div>
        <ReadingLinks items={updates.snapshot?.items.filter(item => item.lessonId === lesson.id).slice(0, 3) || []}/>
        <ContinueReading id={lesson.id} learn={openLesson} progress={progress.record}/>
        <div className="lesson-actions">{hasLab ? <button className="button secondary" onClick={() => {
          lab.current?.focus({ preventScroll: true }); lab.current?.scrollIntoView({ block: "start" });
        }}>{lesson.track === "basics" ? "打开计算实验" : "打开估值情景实验"}</button> : <button className="button secondary" onClick={() => openLesson("paths")}>查看学习路线</button>}
          {index > 0 && <button className="text-button" onClick={() => openLesson(studyOrder[index - 1])}>上一课</button>}
          <button className="button primary" onClick={() => next ? openLesson(next) : openLesson("map")}>
            {next ? stage.ids.includes(next) ? "继续下一课" : "进入下一阶段" : "回顾我的投资框架"}</button></div>
      </article>
    </div>
    {hasLab && <div tabIndex={-1} ref={lab} className="research-lab-anchor">{lesson.track === "basics" ? <LearningLab /> : <EquityScenarioLab />}</div>}
    </>}
  </div>;
}
