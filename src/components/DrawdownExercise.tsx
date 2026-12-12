import { useState } from "react";
import { peakDrawdown } from "@/lib/market-methods";

const sessions = [
  ["2026-06-01", 80], ["2026-06-02", 100], ["2026-06-03", 75],
  ["2026-06-04", 90], ["2026-06-05", 110], ["2026-06-08", 99],
] as const;

const dayLabel = (date: string) => "第 " + (sessions.findIndex(([day]) => day === date) + 1) + " 日";
const percent = (ratio: number) => (ratio * 100).toLocaleString("zh-CN", { maximumFractionDigits: 1 }) + "%";
const x = (index: number) => 37 + index * 54;
const y = (price: number) => 139 - (price - 70) * 2.5;

export function DrawdownExercise() {
  const [cutoff, setCutoff] = useState(2);
  const [date, close] = sessions[cutoff];
  const visible = sessions.slice(0, cutoff + 1);
  const drawdown = peakDrawdown(visible.map(([date, price]) => ({ date, price })));
  const history = visible.map(([, price]) => price).join(" → ");
  return <section className="lesson-exercise drawdown-exercise" aria-labelledby="drawdown-exercise-title">
    <h3 id="drawdown-exercise-title">沿着收盘价，找出先出现的峰和后出现的谷</h3>
    <p>这只虚构股票连续交易六天，期间没有分红或拆股。选一个截止日，沿折线从左往右看，哪一段跌得最深？</p>
    <label>看到第几个交易日
      <select value={cutoff} onChange={event => setCutoff(Number(event.target.value))}>
        {sessions.map(([day], i) => <option value={i} key={day}>{dayLabel(day)}</option>)}
      </select>
    </label>
    <svg viewBox="0 0 345 166" aria-label={"截至" + dayLabel(date) + "，依次收盘 " + history + " 元"} role="img">
      <g fill="#476254" fontSize="12">
        {[70, 90, 110].map(level => <g key={level}>
          <line x1="28" x2="320" y1={y(level)} y2={y(level)} stroke="#d3dfd7"/>
          <text x="24" y={y(level) + 4} textAnchor="end">{level}</text>
        </g>)}
        <text x="5" y="17">元</text>
        {sessions.map(([day], i) => <text key={day} x={x(i)} y="160" textAnchor="middle">第{i + 1}日</text>)}
      </g>
      <polyline points={visible.map(([, price], i) => x(i) + "," + y(price)).join(" ")}
        fill="none" stroke="#296b50" strokeWidth="2.5" />
      {visible.map(([day, price], i) => {
        const peak = drawdown && drawdown.worst > 0 && day === drawdown.peak.date;
        const trough = drawdown && drawdown.worst > 0 && day === drawdown.trough.date;
        return <g key={day}>
          <circle cx={x(i)} cy={y(price)} r="4" fill={trough ? "#9b4b28" : "#296b50"}/>
          <text x={x(i)} y={y(price) - 9} textAnchor="middle" fontSize="13" fill="#193e30">{peak ? "峰 " : trough ? "谷 " : ""}{price}</text>
        </g>;
      })}
    </svg>
    <div aria-live="polite" aria-atomic="true">
      <p>{dayLabel(date)}收盘 {close} 元。此前可见的收盘记录（含当天）为 {history} 元。</p>
      {drawdown ? <div className="le-panels">
        <div className="le-panel"><span>当日回撤</span><strong>{percent(drawdown.current)}</strong>
          <p>用截至当天的最高收盘作比较，当天创新高时回撤归零。</p></div>
        <div className="le-panel"><span>截至当日的最大回撤</span><strong>{percent(drawdown.worst)}</strong>
          <p>{drawdown.worst > 0 ? dayLabel(drawdown.peak.date) + "的 " + drawdown.peak.price + " 元跌至" + dayLabel(drawdown.trough.date) + "的 " + drawdown.trough.price + " 元。"
            : "到这天为止，尚未发生从前高回落。"}</p></div>
      </div> : <p>目前只有一个收盘价。记住这个起点，再揭开下一天，才能比较两天之间的变化。</p>}
    </div>
  </section>;
}
