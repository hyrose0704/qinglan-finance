import { useState } from "react";
import { compareValue, dividendSensitivity, earningsScenario, gordonValue, valuationNumber } from "@/lib/stock-valuation";
import "../stock-valuation.css";

interface Props {
  symbol: string;
  price: number | null;
  currency: "USD" | "CNY";
  units: number;
  privacy: boolean;
}

const labels = ["悲观", "基准", "乐观"];
const example = { eps: ["1.6", "2", "2.4"], pe: ["12", "16", "20"], dividend: "1", rate: "9", growth: "3" };
const blank = { eps: ["", "", ""], pe: ["", "", ""], dividend: "", rate: "", growth: "" };
const book = "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/Inv3ed.htm";
const notes = "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/";
const fmt = (n: number) => n.toLocaleString("zh-CN", { maximumFractionDigits: 4 });
const signed = (n: number) => (n > 0 ? "+" : "") + fmt(n);

export default function StockValuation(props: Props) {
  return <ValuationForm key={props.symbol} {...props} />;
}

function ValuationForm({ symbol, price, currency, units, privacy }: Props) {
  const [inputs, setInputs] = useState(blank);
  const [demo, setDemo] = useState(false);
  const unit = currency === "USD" ? "美元" : "元";
  const quote = price !== null && Number.isFinite(price) && price > 0 ? price : null;
  const valueText = (n: number | null) => n === null ? "—" : fmt(n) + " " + unit;
  const pct = (n: number | null) => n === null ? "—" : signed(n) + "%";
  const impact = (n: number | null) => privacy ? "已隐藏" : units <= 0 ? "仅关注" : n === null ? "—" : signed(n) + " " + unit;
  const scenarios = labels.map((_, i) => earningsScenario(valuationNumber(inputs.eps[i]), valuationNumber(inputs.pe[i]), quote, units));
  const unordered = scenarios.every(item => item.value !== null)
    && (scenarios[0].value! > scenarios[1].value! || scenarios[1].value! > scenarios[2].value!);
  const d = valuationNumber(inputs.dividend), r = valuationNumber(inputs.rate), g = valuationNumber(inputs.growth);
  const today = gordonValue(d, r, g);
  const gap = compareValue(today, quote, units);
  const grid = today !== null && r !== null && g !== null ? dividendSensitivity(d, r, g) : null;

  function field(title: string, value: string, hint: string, update: (value: string) => void, prefix = "") {
    return <label>{title}<input type="text" inputMode="decimal" autoComplete="off" maxLength={24}
      aria-label={prefix + title} placeholder={"例 " + hint} value={value} onChange={e => update(e.target.value)} />
      {value.trim() && valuationNumber(value) === null && <small>请输入数字，百分比无需填 %。</small>}</label>;
  }
  function setScenario(key: "eps" | "pe", index: number, value: string) {
    setInputs(old => ({ ...old, [key]: old[key].map((x, i) => i === index ? value : x) }));
  }

  return <section className="stock-value">
    <div className="sv-head"><div><h3>股票估值实验 · {symbol}</h3>
      <p>{quote === null ? "暂无参考价，仍可试算每股价值。" : "参考价 " + valueText(quote) + " / 股，日期和来源见行情。"} 全部输入使用{unit}。</p></div>
      <div className="sv-actions">
        <button type="button" onClick={() => { setInputs(example); setDemo(true); }}>填入教学示例</button>
        <button type="button" onClick={() => { setInputs(blank); setDemo(false); }}>清空假设</button>
      </div>
    </div>
    <p className="sv-note">{demo ? "正在使用虚构示例或其修改值，与本公司实际财务数据无关。清空后可从头填写。" :
      "请依据财报和自己的判断填写假设。灰字仅作格式示例，页面未自动读取财务数据。"} 假设仅在当前面板暂存，不写入持仓。</p>

    <h4>一年后，每股盈利能支撑什么价格？</h4>
    <p>未来十二个月稀释每股收益（EPS）× 一年后按过去十二个月盈利计算的市盈率（PE）＝ 一年后情景价。固定倍数时，维持今天参考价所需的 EPS ＝ 参考价 ÷ PE。</p>
    <div className="sv-grid">{labels.map((label, i) => {
      const s = scenarios[i], eps = valuationNumber(inputs.eps[i]), pe = valuationNumber(inputs.pe[i]);
      return <div key={label} className={"sv-case" + (i === 1 ? " sv-base" : "")}>
        <strong>{label}</strong>
        <div className="sv-inputs">
          {field("EPS / 股", inputs.eps[i], example.eps[i], v => setScenario("eps", i, v), label)}
          {field("PE / 倍", inputs.pe[i], example.pe[i], v => setScenario("pe", i, v), label)}
        </div>
        {(eps !== null && eps <= 0 || pe !== null && pe <= 0) && <small>盈利和倍数均需为正，亏损时停用此方法。</small>}
        <dl><div><dt>一年后情景价</dt><dd>{valueText(s.value)}</dd></div>
          <div><dt>较参考价</dt><dd>{pct(s.percent)}</dd></div>
          <div><dt>持仓市值变化</dt><dd>{impact(s.impact)}</dd></div>
          <div><dt>维持原价所需 EPS</dt><dd>{valueText(s.requiredEps)}</dd></div></dl>
      </div>;
    })}</div>
    {unordered && <p className="sv-note">情景价与悲观、基准、乐观的顺序不一致，请核对盈利和倍数。保留你填写的原顺序。</p>}
    <p>持仓变化 ＝（情景价 − 参考价）× 当前股数，假设持股不变，未计分红、汇率和税费。反推只要求价格持平，未加入回报要求。三种情景都没有预设概率。</p>
    <p><b>何时重算</b>　用归属普通股的可持续利润除以稀释股数估算 EPS，检查一次性损益和增发。参照同业或自身历史倍数时，先对齐盈利口径、增长和风险。若亏损、周期利润见顶或利率明显变化，应重审整个区间。</p>

    <details><summary>稳定分红股票 · Gordon 估值与敏感性</summary>
      <p>适用于分红稳定、派息能反映长期盈利能力的成熟公司。按年末派息，下一年股利 D₁ ＝ D₀ × (1 + g)，今天每股价值 ＝ D₁ ÷ (r − g)。百分数在计算时除以 100。</p>
      <div className="sv-grid">
        {field("最近年度常规股利 D₀ / 股", inputs.dividend, example.dividend, dividend => setInputs({ ...inputs, dividend }))}
        {field("股东要求年回报 r（%）", inputs.rate, example.rate, rate => setInputs({ ...inputs, rate }))}
        {field("股利永续年增长 g（%）", inputs.growth, example.growth, growth => setInputs({ ...inputs, growth }))}
      </div>
      {today === null ? <p className="sv-note">请填正的年度股利和要求回报率。增长率可以为负，但必须高于 −100% 且低于要求回报率。</p>
        : <><dl className="sv-result">
          <div><dt>今天每股估值</dt><dd>{valueText(today)}</dd></div>
          <div><dt>较参考价</dt><dd>{pct(gap.percent)}</dd></div>
          <div><dt>持仓估值差额</dt><dd>{impact(gap.impact)}</dd></div>
        </dl><p>差额按今天估值与参考价之差乘股数计算。它与上方一年后情景价的时点不同，不能相加，也不代表实际盈亏。</p></>}
      {grid && <table><caption>每股估值（{unit}） · 两个利率假设各变动 1 个百分点</caption>
        <thead><tr><th scope="col">r ＼ g</th>{grid[0].cells.map((cell, j) => <th key={j} scope="col">{fmt(cell.growthPct)}%</th>)}</tr></thead>
        <tbody>{grid.map((row, i) => <tr key={i}><th scope="row">{fmt(row.requiredPct)}%</th>
          {row.cells.map((cell, j) => <td key={j} className={i === 1 && j === 1 ? "sv-center" : ""}>{cell.value === null ? "—" : fmt(cell.value)}</td>)}</tr>)}</tbody>
      </table>}
      <p>中心格采用你的输入，横向改变增长率时同步重算下一年股利。破折号表示条件不成立。r 与 g 越接近，微小改动越容易放大估值误差。</p>
      <p><b>何时停用</b>　剔除特别股息，用同币种的名义回报与增长假设。长期增长需有再投资和盈利支持。停派、派息率剧变、主要靠回购回报股东或仍在高速扩张时，应另看多阶段模型和现金流。</p>
    </details>

    <footer>方法参考　Aswath Damodaran《Investment Valuation》第三版。情景设置与持仓换算由本站设计。
      <div><a href={book + "#ch18"} target="_blank" rel="noreferrer">第 18 章 · 盈利倍数</a>
        <a href={notes + "earnmult.pdf"} target="_blank" rel="noreferrer">作者讲义 PDF</a></div>
      <div><a href={book + "#ch13"} target="_blank" rel="noreferrer">第 13 章 · 股利折现</a>
        <a href={notes + "ddm.pdf#page=4"} target="_blank" rel="noreferrer">稳定增长示例 PDF 第 4 页</a></div>
    </footer>
  </section>;
}
