import { useState } from "react";
import { aggregateCandles, averageClose, bars, describeCandle, firstPrevious, type Candle } from "@/lib/candles";
import "../candle-lab.css";

const fixed = (value: number) => value.toFixed(2);
const signed = (value: number) => (value > 0 ? "+" : "") + fixed(value);
const color = (bar: Candle) => bar.close > bar.open ? "#ba4036" : bar.close < bar.open ? "#10765c" : "#48546a";
const weeks = [0, 5, 10].map(start => aggregateCandles(bars.slice(start, start + 5)));

function Stick({ bar, x, width, y }: {
  bar: Candle; x: number; width: number; y: (price: number) => number;
}) {
  const ink = color(bar);
  const top = y(Math.max(bar.open, bar.close));
  const height = Math.abs(y(bar.open) - y(bar.close));
  return <g>
    <line x1={x} x2={x} y1={y(bar.high)} y2={y(bar.low)} stroke={ink} strokeWidth={width > 35 ? 3 : 2}/>
    <rect x={x - width / 2} y={top - (height < 2 ? 1 : 0)} width={width} height={Math.max(2, height)} fill={ink}/>
  </g>;
}

function Anatomy({ bar, previous }: { bar: Candle; previous: number }) {
  const max = Math.max(bar.high, previous), min = Math.min(bar.low, previous);
  const y = (value: number) => 28 + (max - value) / (max - min) * 190;
  const first = bar.open >= bar.close ? "开盘" : "收盘";
  const second = first === "开盘" ? "收盘" : "开盘";
  const top = Math.max(bar.open, bar.close), bottom = Math.min(bar.open, bar.close);
  const mid = (top + bottom) / 2;
  const { direction, upper, lower, body, change } = describeCandle(bar, previous);
  return <div className="candle-anatomy">
    <svg viewBox="0 0 320 252" role="img" aria-label={direction + "，最高 " + bar.high + "，最低 " + bar.low + "，开盘 " + bar.open + "，收盘 " + bar.close}>
      <path d={"M10 " + y(previous) + " H310"} stroke="#9c7734" strokeDasharray="4 4"/>
      <Stick bar={bar} x={148} width={53} y={y}/>
      <g fill="none" stroke="#809389">
        <path d={"M148 " + y(bar.high) + " L96 29 H13"}/>
        <path d={"M148 " + y(bar.low) + " L96 205 H13"}/>
        <path d={"M175 " + y(top) + " L216 68 H305"}/>
        <path d={"M175 " + y(bottom) + " L216 177 H305"}/>
      </g>
      <g fill="#284836" fontSize="15">
        <text x="13" y="21">最高 {fixed(bar.high)}</text>
        <text x="13" y="197">最低 {fixed(bar.low)}</text>
        <text x="305" y="60" textAnchor="end">{first} {fixed(top)}</text>
        <text x="305" y="169" textAnchor="end">{second} {fixed(bottom)}</text>
        <text x="13" y="242" fill="#805e1c">虚线为昨收 {fixed(previous)}</text>
        <text x="305" y="242" textAnchor="end" fill={color(bar)}>{direction}</text>
      </g>
      {body > 0 && Math.abs(y(top) - y(bottom)) > 24 &&
        <text x="148" y={y(mid) + 5} fill="white" fontSize="14" textAnchor="middle">实体</text>}
      {y(top) - y(bar.high) > 22 &&
        <text x="137" y={(y(bar.high) + y(top)) / 2 + 4} textAnchor="end" fontSize="13" fill="#385745">上影线</text>}
      {y(bar.low) - y(bottom) > 22 &&
        <text x="137" y={(y(bottom) + y(bar.low)) / 2 + 4} textAnchor="end" fontSize="13" fill="#385745">下影线</text>}
    </svg>
    <div aria-live="polite" className="candle-explain">
      <strong>{direction}，较昨收{change > 0 ? "上涨" : change < 0 ? "下跌" : "持平"} {fixed(Math.abs(change))}%</strong>
      <p>先比开盘。收盘 {fixed(bar.close)} {bar.close > bar.open ? "高于" : bar.close < bar.open ? "低于" : "等于"}开盘 {fixed(bar.open)}，所以画{direction}。</p>
      <p>再比昨收。({fixed(bar.close)} ÷ {fixed(previous)} − 1) × 100% = {signed(change)}%。</p>
      <dl>
        <dt>上影线</dt><dd>最高减实体上端 = {fixed(upper)} 元</dd>
        <dt>实体</dt><dd>开收盘的绝对差 = {fixed(body)} 元</dd>
        <dt>下影线</dt><dd>实体下端减最低 = {fixed(lower)} 元</dd>
      </dl>
    </div>
  </div>;
}

function SingleCandle({ shadows }: { shadows: boolean }) {
  const initial = shadows ? 2 : 0;
  const [index, setIndex] = useState(initial);
  const [close, setClose] = useState(bars[initial].close);
  const bar = { ...bars[index], close };
  const previous = index ? bars[index - 1].close : firstPrevious;
  function select(next: number) {
    setIndex(next);
    setClose(bars[next].close);
  }
  return <>
    <div className="candle-buttons" role="group" aria-label="切换 K 线示例">
      {["高开后回落", "低开后回升", "开盘等于收盘"].map((name, i) =>
        <button key={name} aria-pressed={index === i} onClick={() => select(i)}>{name}</button>)}
    </div>
    <Anatomy bar={bar} previous={previous}/>
    <label className="close-slider">拖动收盘价 <strong>{fixed(close)} 元</strong>
      <input type="range" aria-label="模拟收盘价" min={bar.low} max={bar.high} step="0.01"
        value={close} onChange={event => setClose(Number(event.target.value))}/>
    </label>
    <div className="candle-tools"><button onClick={() => setClose(bar.open)}>让收盘等于开盘</button>
      <button onClick={() => select(index)}>还原示例</button></div>
    <p>试着让收盘等于开盘。实体缩成横线以后，最高和最低仍然可见。只凭这根线，能知道当天先到最高还是先到最低吗？</p>
    <details><summary>看两种可能的成交顺序</summary>
      <p>开盘 {fixed(bar.open)} → 最高 {fixed(bar.high)} → 最低 {fixed(bar.low)} → 收盘 {fixed(close)}</p>
      <p>开盘 {fixed(bar.open)} → 最低 {fixed(bar.low)} → 最高 {fixed(bar.high)} → 收盘 {fixed(close)}</p>
      <p>两条路径画出的日 K 线相同。要查先后顺序，可以继续查看分时图或逐笔成交。</p>
    </details>
  </>;
}

function Series({ lesson }: { lesson: string }) {
  const [weekly, setWeekly] = useState(lesson === "candle-timeframes");
  const [day, setDay] = useState(["gaps-adjustment", "trend-levels", "breakout-check", "volume-turnover"].includes(lesson) ? 10 : 4);
  const rows = weekly ? weeks : bars;
  const index = weekly ? Math.floor(day / 5) : day;
  const bar = rows[index], previous = index ? rows[index - 1].close : firstPrevious;
  const { direction, change } = describeCandle(bar, previous);
  const average = averageClose(rows, index, 5);
  const unit = weekly ? "周" : "日";
  const select = (i: number) => setDay(weekly ? i * 5 + 4 : i);
  const x = (i: number) => 56 + (i + 0.5) * 508 / rows.length;
  const y = (price: number) => 18 + (12 - price) * 78;
  const width = weekly ? 42 : 17;
  const points = rows.map((_, i) => {
    const value = averageClose(rows, i, 5);
    return value === null ? "" : x(i) + "," + y(value);
  }).join(" ");
  return <>
    <div className="candle-buttons" role="group" aria-label="切换周期">
      <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>日 K</button>
      <button aria-pressed={weekly} onClick={() => setWeekly(true)}>周 K</button>
    </div>
    <div className="candle-chart">
      <svg viewBox="0 0 576 320" role="img" aria-label={unit + "线、成交量" + (weekly ? "" : "与五日均线")}>
        <rect x={x(index) - 254 / rows.length} y="8" width={508 / rows.length} height="284" fill="#edf2e6"/>
        {[10, 10.5, 11, 11.5, 12].map(v => <g key={v}>
          <text x="42" y={y(v) + 6} textAnchor="end">{v}</text>
          <path d={"M52 " + y(v) + " H566"} stroke="#d9e4dc"/>
        </g>)}
        <text x="8" y="224">量</text>
        {rows.map((row, i) => {
          const volumeHeight = row.volume / Math.max(...rows.map(r => r.volume)) * 68;
          return <g key={i}>
            <Stick bar={row} x={x(i)} width={width} y={y}/>
            <rect x={x(i) - width / 2} y={288 - volumeHeight} width={width} height={volumeHeight} fill={color(row)} opacity=".76"/>
            <text x={x(i)} y="312" textAnchor="middle">{i + 1}</text>
          </g>;
        })}
        {!weekly && <polyline points={points} stroke="#a36a12" fill="none" strokeWidth="2.8"/>}
      </svg>
      <div className="candle-targets" role="group" aria-label="选取一根 K 线">
        {rows.map((_, i) => <button key={i} aria-label={"第 " + (i + 1) + unit} aria-pressed={index === i} onClick={() => select(i)}/>)}
      </div>
    </div>
    <div className="candle-step">
      <button disabled={!index} onClick={() => select(index - 1)}>上一{unit}</button>
      <strong>第 {index + 1} {unit} · {direction} · {signed(change)}%</strong>
      <button disabled={index === rows.length - 1} onClick={() => select(index + 1)}>下一{unit}</button>
    </div>
    <div aria-live="polite">
      <p>开 {fixed(bar.open)}　高 {fixed(bar.high)}　低 {fixed(bar.low)}　收 {fixed(bar.close)} 元。较上期收盘 {fixed(previous)} 元变动 {signed(change)}%。</p>
      <p>下方柱高表示成交量，本{unit}成交 {bar.volume} 万股。{index > 0 && "上" + unit + "成交 " + rows[index - 1].volume + " 万股，本期是上期的 " + fixed(bar.volume / rows[index - 1].volume) + " 倍。"}</p>
      {weekly ? <p>本周合并第 {index * 5 + 1} 至 {index * 5 + 5} 日。开盘取第一天，收盘取最后一天，高低价取全周极值，成交量逐日相加。切回日线可逐根核对。</p> :
        <p>金色线是最近五个收盘价的平均值（MA5）。{average === null ? "目前不足五天，从第 5 日开始画线。" :
          "第 " + (index + 1) + " 日的 MA5 = (" + rows.slice(index - 4, index + 1).map(r => fixed(r.close)).join(" + ") + ") ÷ 5 = " + average.toFixed(3) + " 元。"}</p>}
    </div>
    <details><summary>练习 · 第 11 日放量跳空，下一天发生了什么？</summary>
      <p>第 11 日最低 11.12 元，高于前一日最高 11.06 元，中间有 0.06 元缺口。成交量从 100 增至 265 万股。第 12 日最低回到 10.85 元，穿过了整个缺口。</p>
      <p>若原先判断依赖“收盘持续站在前期高点上方”，第 12 日收盘 10.91 元就需要重新评估。换成周线看看，哪些日内信息消失了？</p>
    </details>
  </>;
}

export function CandleLab({ lesson }: { lesson: string }) {
  const [single, setSingle] = useState(["candle-basics", "candle-shadows"].includes(lesson));
  return <section className="candle-lab" aria-label="K 线练习">
    <div className="candle-heading"><h3>{single ? "拆开一根 K 线" : "读一段量价图"}</h3>
      <button onClick={() => setSingle(!single)}>{single ? "看连续 15 天 →" : "回到单根 K 线"}</button>
    </div>
    <small>虚构行情 · 红色表示收盘高于开盘，绿色表示收盘低于开盘。示例期间没有分红或拆股。</small>
    {single ? <SingleCandle shadows={lesson === "candle-shadows"}/> : <Series lesson={lesson}/>}
  </section>;
}
