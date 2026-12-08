import { useState } from "react";
import { fundScenario } from "@/lib/fund-scenario";
import { money } from "@/lib/finance";

const percent = (value: number) => (value * 100).toFixed(2) + "%";
const empty = { nav: "", exposure: "", move: "", fx: "", drag: "", premium: "" };
type Field = keyof typeof empty;

export default function FundValuation({ spot, etf, units, currency, privacy, date }: {
  spot: number | null; etf: boolean; units: number; currency: string; privacy: boolean; date: string;
}) {
  const [fields, set] = useState(empty);
  const [example, setExample] = useState(false);
  function input(key: Field, label: string, hint: string) {
    return <label>{label}<input type="number" step="any" placeholder={hint} value={fields[key]}
      onChange={event => set({ ...fields, [key]: event.target.value })} /></label>;
  }
  const needed = etf ? Object.keys(empty) as Field[] : ["exposure","move","fx","drag"] as Field[];
  const ready = needed.every(k => fields[k].trim());
  const nav = etf ? Number(fields.nav) : spot;
  const move = Number(fields.move) / 100;
  const calc = (change: number) => ready && spot && nav !== null ? fundScenario(spot, nav, Number(fields.exposure) / 100,
    change, Number(fields.fx) / 100, Number(fields.drag) / 100, etf ? Number(fields.premium) / 100 : 0) : null;
  const center = calc(move);
  return <section className="fund-model">
    <h2>{etf ? "ETF 折溢价与持仓情景" : "基金净值与持仓情景"}</h2>
    <p>同一段时间内，底层资产、汇率和费用分别影响多少？请统一按你要研究的期间填累计变化，例如未来一个月。其余仓位假设不变。适用于能用一组资产近似的普通基金。</p>
    <div className="research-actions">
      <button className="button secondary" onClick={() => {
        set({ nav: spot ? String(spot) : "", exposure: "95", move: "3", fx: "0", drag: "0.05", premium: "0" }); setExample(true);
      }}>试用教学假设</button>
      <button className="text-button" onClick={() => { set(empty); setExample(false); }}>清空</button>
    </div>
    {example && <p className="warning-box">已载入可修改的教学假设。{etf && "示例暂设净值等于市价，实际折溢价请查基金公告。"}请核对每项输入。</p>}
    <div className="research-fields">
      {etf && input("nav", date + " 同日每份净值（" + currency + "）", "查基金公司披露，须同币种")}
      {input("exposure", "受影响资产占净值比例（%）", "例如 95，范围 0 到 100")}
      {input("move", "底层资产原币涨跌（%）", "例如 3 或 -3")}
      {input("fx", "底层货币相对基金计价货币涨跌（%）", "无汇率影响填 0")}
      {input("drag", "期间费用及其他损耗（%）", "仅填尚未计入的部分，忽略填 0")}
      {etf && input("premium", "期末市场溢价率（%）", "折价填负数，回到净值填 0")}
    </div>
    {!spot ? <p>尚缺有日期的{etf ? "收盘价" : "净值"}，暂不估算。</p> : !ready ? <p>填齐假设后显示三种情景和保本所需的底层涨幅。</p> : !center ?
      <p role="alert">请核对净值和百分比。净值须为正，仓位在 0 到 100% 之间，损耗在 0 到 100% 之间且不能为 100%，汇率和溢价变化须大于 −100%。</p> : <>
      {etf && <p>按输入净值计算，起点{center.startingPremium < 0 ? "折价" : "溢价"} {percent(Math.abs(center.startingPremium))}。即使净值上涨，溢价收窄也可能让交易价格下跌。跨时区净值与收盘时点可能不同。</p>}
      <p>固定其他条件，把底层涨跌上下各调 5 个百分点，观察结果对假设有多敏感。这三个情景没有指定发生概率。</p>
      <div className="research-cases">{[-0.05,0,0.05].map(delta => {
        const result = calc(move + delta);
        return <article key={delta}><small>底层 {percent(move + delta)}</small>
          {result ? <><strong>{percent(result.change)}</strong><p>期末净值 {money(result.endNav,4)} {currency}</p>
            {etf && <p>期末市价 {money(result.endPrice,4)} {currency}</p>}
            {!privacy && units > 0 && <p>持仓变化 {money((result.endPrice - spot) * units,2)} {currency}</p>}</> : <p>超出适用范围</p>}</article>;
      })}</div>
      {center.breakEven !== null && <p>其余假设不变，{center.breakEven < -1 ? "即使这部分资产全部损失，模型期末价值仍高于起点。请复核溢价假设。" :
        "底层资产回报达到 " + percent(center.breakEven) + " 时，期末价值与本次起点相同。"}未考虑个人买入成本和交易费用。</p>}
    </>}
    <details><summary>公式、来源与何时需要重算</summary>
      <p>单位净值 =（基金资产 − 负债）÷ 总份额。场内折溢价率 = 市价 ÷ 同期单位净值 − 1。</p>
      <p>青览据此做简化情景。设仓位为 w，底层回报为 r，汇率变动为 f，期间损耗为 c。期末净值 = 起始净值 × [1 − w + w × (1 + r) × (1 + f)] × (1 − c)。ETF 期末市价再乘以（1 + 期末溢价率）。</p>
      <p>若基金调整仓位、对冲汇率、发生分红或跟踪偏离扩大，需要重新估算。已用人民币回报时请勿重复计汇率。杠杆、反向和多币种复杂组合不适用。</p>
      <p>净值概念参见 <a href="https://saylordotorg.github.io/text_personal-finance/s21-01-mutual-funds.html" target="_blank" rel="noreferrer">《Personal Finance》第 17.1 节 ↗</a> 和 <a href="https://www.investor.gov/introduction-investing/investing-basics/glossary/net-asset-value" target="_blank" rel="noreferrer">美国证监会投资者教育网站 ↗</a>。情景幅度由青览设定。</p>
    </details>
  </section>;
}
