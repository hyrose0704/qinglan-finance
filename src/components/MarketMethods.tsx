import { marketMethods } from "@/lib/market-methods";
import type { Security } from "@/lib/portfolio";
import "./market-methods.css";

type Props = { item: Security; day: string; units: number; privacy: boolean };
const book = "https://bookdown.org/compfinezbook/introFinRbook/";
const external = { target: "_blank", rel: "noopener noreferrer" };
const percent = (value: number, signed = false) =>
  (signed && value > 0 ? "+" : "") + (100 * value).toFixed(2) + "%";
const price = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 4 });

function Sources() {
  return <details className="mm-notes">
    <summary>计算方法、假设与教材出处</summary>
    <p>区间涨跌 = 末值 ÷ 初值 − 1。每期对数收益 r = ln(本期值 ÷ 上期值)。取样本标准差 s = √[Σ(r − 平均收益)² ÷ (n − 1)]，按 252 个交易期折算年化波动率 s√252。</p>
    <p>若各期波动相近、收益互不相关，k 期的波动尺度为 s√k。假设漂移为零，把正负一个标准差换回涨跌幅，得到 exp(±s√k) − 1。仓位变化 = 数量 × 末值 × 涨跌幅。</p>
    <p>收益与波动公式见 Eric Zivot《Introduction to Computational Finance and Financial Econometrics with R》的
      <a {...external} href={book + "Return-Calculations.html#continuously-compounded-returns"}>第 1 章收益</a>、
      <a {...external} href={book + "The-Gaussian-White-Noise-Model.html#the-gwn-model-for-continuously-compounded-returns"}>第 6 章时间平方根法则</a>、
      <a {...external} href={book + "Estimation-of-The-GWN-Model.html#Estimators-for-the-Parameters-of-the-GWN-Model"}>第 7 章公式 7.12–7.13</a>。</p>
    <p>每期回撤 = 1 − 当期值 ÷ 区间内截至当期的最高值。最大回撤取其中最大值，以跌幅的正数表示。参见 Daniel P. Palomar
      <a {...external} href="https://bookdown.org/palomar/portfoliooptimizationbook/10.5-drawdown-portfolios.html">《Portfolio Optimization》第 10.5 节</a>。</p>
    <p>青览选用最近最多 20 期，只有相邻记录明确可比、相隔不超过 15 天才衔接。20 期跨度超过 45 天时暂停年化。5 期和 20 期均线取对应期数的算术平均。窗口、门槛和观察条件均由青览设定，未验证择时胜率。</p>
    <p>按所载收盘、指数或单位净值计算。分红、拆股、复权口径和净值披露延迟可能影响比较。未另计现金分红、费用、税款或汇率变化。</p>
  </details>;
}

function signal(last: number, short: number, long: number) {
  if (last > short && short > long) return "末值高于两条均线，短期偏强。若后续跌破短均线且短均线转向下，需重新评估强势能否持续。";
  if (last < short && short < long) return "末值低于两条均线，短期偏弱。若后续收回短均线且与长均线的差距缩小，弱势可能缓和。";
  return "两条均线与末值尚未形成一致方向。接下来观察末值能否持续高于两线或跌到两线下方，同时看短均线是否同向变化。";
}

export default function MarketMethods({ item, day, units, privacy }: Props) {
  const data = marketMethods(item, day, privacy ? 0 : units);
  const label = item.kind === "fund" ? "净值" : item.kind === "index" ? "点位" : "收盘价";
  const unit = item.kind === "index" ? "点" : item.currency === "USD" ? "美元" : "元";
  const money = (value: number) => value.toLocaleString("zh-CN", { signDisplay: "exceptZero", maximumFractionDigits: 2 }) + unit;
  return <div className="market-methods">
    <b>历史波动与趋势</b>
    {!data ? <p>截至 {day} 暂无带日期的{label}，等待补充。</p> : <>
      <p>{data.first.date}{data.count > 0 && " 至 " + data.last.date} · {data.count} 期连续可比涨跌 · 末次{label} {price(data.last.price)} {unit}</p>
      {data.stale && <p>{day} 暂无{label}，以下仅回看已有记录，待当期数据补齐后再做仓位情景测算。</p>}
      {data.interval !== null && data.drawdown && <>
        <dl className="mm-stats">
          <div><dt>区间涨跌</dt><dd>{percent(data.interval, true)}</dd></div>
          <div><dt>最大回撤</dt><dd>{percent(data.drawdown.worst)}</dd></div>
          <div><dt>距区间高点跌幅</dt><dd>{percent(data.drawdown.current)}</dd></div>
          <div><dt>年化历史波动率</dt><dd>{data.annual === null ? "待补" : percent(data.annual)}</dd></div>
        </dl>
        {data.drawdown.worst > 0 && <p>最大回撤发生在 {data.drawdown.peak.date} 的 {price(data.drawdown.peak.price)} 到 {data.drawdown.trough.date} 的 {price(data.drawdown.trough.price)} 之间。</p>}
        <a href="#learn/peak-drawdown">用六个收盘价练习找峰和谷 →</a>
      </>}
      {data.short !== null && <p>5 期均线 {price(data.short)}{data.long === null ? "，20 期均线待补。" : "，20 期均线 " + price(data.long) + "。" + signal(data.last.price, data.short, data.long)}</p>}
      {data.annual === null && <p>{data.sparse ? "记录过于稀疏，暂停按日折算波动。" : "年化波动与情景测算需连续 20 期涨跌，目前还差 " + (20 - data.count) + " 期。只提供昨收参考值时，无法确认连续日期。"}</p>}
      {data.scenarios.length > 0 && <>
        <b>如果接下来波动一个历史标准差</b>
        <div className="mm-scenarios">
          {data.scenarios.map(s => <div key={s.periods}>
            <b>后续 {s.periods} 期</b>
            {([["下行", s.down], ["上行", s.up]] as const).map(([direction, move]) =>
              <div key={direction}>{direction} {percent(move.change, true)} 至 {price(move.price)} {unit}
                {move.impact !== null && <strong> · 仓位 {money(move.impact)}</strong>}</div>)}
          </div>)}
        </div>
        <small>以上为假设情景，不提供方向概率或预测区间。突发消息、跳空或波动加剧时，实际变化可能大得多。
          {data.scenarios[0].up.impact !== null && "仓位按当前录入数量固定不变估算。"}
        </small>
      </>}
    </>}
    <Sources />
  </div>;
}
