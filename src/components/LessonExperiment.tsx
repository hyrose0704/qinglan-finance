import { useState } from "react";
import { returnContributions } from "@/lib/portfolio";
import { goalFunding, goldSale, housingMix, rentalCashFlow, safetyMargin, signalEvidence, withdrawalPath } from "@/lib/lesson-experiments";
import { DrawdownExercise } from "./DrawdownExercise";
import "../lesson-experiment.css";

const format = (n: number, digits = 2) => n.toLocaleString("zh-CN", { maximumFractionDigits: digits });
const yuan = (n: number) => format(n) + " 元";
const pct = (n: number | null) => n === null ? "无定义" : format(n * 100) + "%";
type Panel = { title: string; main: string; rows: [string, string][] };
type Experiment = {
  title: string;
  fields: [string, number][];
  hint: string;
  compare: (values: number[]) => { panels: Panel[]; takeaway: string } | null;
};

const experiments = new Map<string, Experiment>([
  ["housing-yield", {
    title: "租金、欠款和房价，各自改变了什么？",
    fields: [["期初房价 / 元", 3000000], ["每月租金 / 元", 5000], ["全年空置 / 月", 1], ["年经营开支 / 元", 7000],
      ["全年归还本金 / 元", 24000], ["全年支付利息 / 元", 36000], ["全年房价涨跌 / %", 0]],
    hint: "房价须大于零，空置期 0 到 12 个月，跌幅最多 100%。本息取自还款表，假定按时收租，不计大修、所得税和交易费用。",
    compare: ([price, rent, vacant, expenses, principal, interest, change]) => {
      const r = rentalCashFlow(price, rent, vacant, expenses, principal, interest, change);
      if (!r) return null;
      return {
        panels: [
          { title: "房子本身的净租金收益率", main: pct(r.netYield),
            rows: [["满租毛收益率", pct(r.grossYield)], ["全年实收租金", yuan(r.collected)], ["净经营收入", yuan(r.operating)]] },
          { title: "全年还贷后现金流", main: yuan(r.afterDebt),
            rows: [["贷款余额减少", yuan(principal)], ["房屋市值变化", yuan(r.marketChange)], ["家庭净资产变化", yuan(r.equityChange)]] },
        ],
        takeaway: (r.afterDebt < 0 ? "全年需要另补 " + yuan(-r.afterDebt) : "全年还贷后剩余 " + yuan(r.afterDebt))
          + "。把还掉的本金和房屋市值变化加回现金流，净资产变化为 " + yuan(r.equityChange) + "。试着只改房价涨跌，看看现金流是否变化。",
      };
    },
  }],
  ["housing-price-index", {
    title: "如果这月高价小区卖得更多，均价会怎样？",
    fields: [["上月甲成交面积占比 / %", 20], ["本月甲成交面积占比 / %", 50], ["甲单价涨跌 / %", -2], ["乙单价涨跌 / %", -2]],
    hint: "上月甲、乙每平方米分别为 30,000 元、10,000 元。占比填 0 到 100，剩余归乙，单价须大于零。假设两小区内部房源品质不变。",
    compare: ([before, now, a, b]) => {
      const r = housingMix(before, now, a, b);
      if (!r) return null;
      return {
        panels: [
          { title: "按本月成交占比计算的涨跌", main: pct(r.observedRate),
            rows: [["上月每平方米", yuan(r.before)], ["本月每平方米", yuan(r.current)]] },
          { title: "固定上月占比后的涨跌", main: pct(r.fixedRate),
            rows: [["甲的固定占比", pct(before / 100)], ["本月每平方米", yuan(r.fixed)]] },
        ],
        takeaway: "两种涨幅相差 " + format(Math.abs(r.observedRate - r.fixedRate) * 100)
          + " 个百分点。把两个月的成交占比调成一样，看看差距是否消失。这个简化计算只演示成交结构的影响。",
      };
    },
  }],
  ["return-contribution", {
    title: "两笔持仓一涨一跌，哪一笔影响更大？",
    fields: [["股票期初市值 / 元", 8000], ["股票涨跌 / %", 2], ["基金期初市值 / 元", 2000], ["基金涨跌 / %", -5]],
    hint: "两笔市值都须大于零，跌幅最多 100%。假设起止日相同，均以人民币计价，期间没有交易、分红或其他费用。",
    compare: ([stock, stockRate, fund, fundRate]) => {
      const result = returnContributions([
        { name: "股票", opening: stock, amount: stock * (stockRate / 100) },
        { name: "基金", opening: fund, amount: fund * (fundRate / 100) },
      ]);
      if (!result) return null;
      const panels = result.items.map((item): Panel => ({
        title: item.name + "对组合的贡献", main: format(item.contribution * 100, 3) + " 个百分点",
        rows: [["期初权重", pct(item.weight)], ["单项涨跌", pct(item.change)], ["市值变化", yuan(item.amount)]],
      }));
      return {
        panels,
        takeaway: "两笔期初共 " + yuan(result.opening) + "，合计变动 " + yuan(result.amount)
          + "，组合涨跌 " + pct(result.change) + "。对调两笔期初市值，观察组合涨跌方向有没有改变。",
      };
    },
  }],
  ["gold-exit-price", {
    title: "按回购报价卖出，这笔黄金能收回多少？",
    fields: [["回购计价重量 / 克", 10], ["机构回购价 / 元每克", 702], ["另收的固定卖出费用 / 元", 20], ["这批黄金的实付总成本 / 元", 7200]],
    hint: "重量和回购报价须大于零。报价已含的折价只计一次，若卖出时没有另收费用就填 0。总成本填对应克数当初实际付出的金额。",
    compare: ([grams, bid, fee, cost]) => {
      const result = goldSale(grams, bid, fee, cost);
      if (!result) return null;
      return {
        panels: [
          { title: "卖出净额", main: yuan(result.net),
            rows: [["克数 × 回购价", yuan(grams * bid)], ["单列扣费", yuan(fee)]] },
          { title: "扣费后盈亏", main: yuan(result.pnl),
            rows: [["实付总成本", yuan(cost)], ["保本回购报价（约）", format(result.breakEven, 4) + " 元/克"]] },
        ],
        takeaway: "固定费用和克数不变，把回购价每克调高 1 元，净额就增加 " + yuan(grams) + "。将保本回购报价填回输入框，核对盈亏是否接近零。",
      };
    },
  }],
  ["goal-funding", {
    title: "每月要存多少，才能按时付款？",
    fields: [["到期目标 / 元", 120000], ["专用本金 / 元", 50000], ["月数", 36], ["月净收益率 / %", 0.2], ["每月可存 / 元", 1850]],
    hint: "每月末存一次。金额须非负，月数为 1 至 600 的整数，月净收益率大于 −100% 且不超过 100%。",
    compare: ([target, principal, months, rate, saving]) => {
      const assumed = goalFunding(target, principal, months, rate, saving);
      const flat = goalFunding(target, principal, months, 0, saving);
      if (!assumed || !flat) return null;
      const panel = (title: string, x: NonNullable<typeof assumed>): Panel => ({
        title, main: "每月约需 " + yuan(x.required),
        rows: [["按可存金额到期", yuan(x.projected)], [x.gap < 0 ? "到期缺口" : "超出目标", yuan(Math.abs(x.gap))]],
      });
      return {
        panels: [panel("按填写的月收益率", assumed), panel("若收益为零", flat)],
        takeaway: (flat.gap < 0 ? "零收益时仍差 " + yuan(-flat.gap) + "。试着延长月数，或增加每月储蓄。" : "即使收益为零，按当前金额也能达到目标。试试付款提前半年会怎样。")
          + " 月储蓄显示近似值，实际安排可向上取整。",
      };
    },
  }],
  ["sequence-risk", {
    title: "把两年收益对调，提款还能照常吗？",
    fields: [["起始本金 / 万元", 100], ["每年末计划取 / 万元", 10], ["收益 A / %", -20], ["收益 B / %", 25]],
    hint: "先计算当年收益，再从余额中提款。金额须非负，年收益率最低 −100%。余额不足时只取剩余金额，缺口单列。",
    compare: ([start, draw, a, b]) => {
      const ab = withdrawalPath(start, draw, a, b), ba = withdrawalPath(start, draw, b, a);
      if (!ab || !ba) return null;
      const wan = (n: number) => format(n, 4) + " 万元";
      const panel = (title: string, x: NonNullable<typeof ab>): Panel => ({
        title, main: "最终剩 " + wan(x.balance),
        rows: [["第一年取后余额", wan(x.years[0].balance)], ["两年实际取出", wan(x.years[0].taken + x.years[1].taken)], ["未满足提款", wan(x.unmet)]],
      });
      return {
        panels: [panel("先 A 后 B", ab), panel("先 B 后 A", ba)],
        takeaway: "两条路径期末相差 " + wan(Math.abs(ab.balance - ba.balance)) + "。"
          + (ab.unmet || ba.unmet ? "至少一条路径无法按计划提款。余额相同也可能有不同的支出缺口。"
            : draw === 0 ? "没有提款时，两个增长因子的乘法顺序不影响终值。" : "首年取走的资金无法参与第二年回报。把提款改成 0 再比较。"),
      };
    },
  }],
  ["base-rates", {
    title: "信号触发后，跑赢基准的比例是多少？",
    fields: [["公告总次数", 1000], ["其中跑赢次数", 100], ["跑赢且触发次数", 80], ["未跑赢但触发次数", 180]],
    hint: "填非负整数，总次数须大于零。跑赢次数不能超过总数，触发次数不能超过各自组内样本数。",
    compare: ([total, wins, hits, falseAlarms]) => {
      const x = signalEvidence(total, wins, hits, falseAlarms);
      if (!x) return null;
      return {
        panels: [
          { title: "已知跑赢，信号触发了吗？", main: pct(x.recall),
            rows: [["跑赢样本", format(wins)], ["其中触发", format(hits)], ["其中漏报", format(x.missed)]] },
          { title: "已知触发，后来跑赢了吗？", main: pct(x.posterior),
            rows: [["触发样本", format(x.triggered)], ["其中跑赢", format(hits)], ["其中误报", format(falseAlarms)]] },
        ],
        takeaway: "全样本跑赢比例为 " + pct(x.prior) + "，未跑赢样本中的误报率为 " + pct(x.falsePositiveRate) + "。"
          + (x.triggered ? "触发后跑赢比例用 " + format(hits) + " 除以 " + format(x.triggered) + "。只改误报次数，观察哪个比例会变。历史比例无法保证下一次结果。" : "没有触发样本，无法估计看到信号后跑赢的比例。"),
      };
    },
  }],
  ["value-margin-of-safety", {
    title: "安全边际能承受现金流和回报要求一起变动吗？",
    fields: [["每股报价 / 元", 28], ["基准年现金 / 元每股", 4], ["基准要求年回报 / %", 10], ["对照年现金 / 元每股", 3], ["对照要求年回报 / %", 12]],
    hint: "假设每年末分配相同金额并永久持续。每股价值＝每年每股可分配现金÷要求年回报率。报价和回报率须为正，现金须非负。",
    compare: ([price, cash, rate, otherCash, otherRate]) => {
      const base = safetyMargin(price, cash, rate), other = safetyMargin(price, otherCash, otherRate);
      if (!base || !other) return null;
      const panel = (title: string, x: NonNullable<typeof base>): Panel => ({
        title, main: "每股估值 " + yuan(x.value),
        rows: [["按估值算折价", pct(x.discount)], ["从报价到估值的变动", pct(x.priceChange)], ["支撑报价所需年现金", yuan(x.breakEvenCash)]],
      });
      return {
        panels: [panel("基准假设", base), panel("对照假设", other)],
        takeaway: "折价以估值为分母，负值表示报价高于估值。价格变动以报价为分母，未计时间和分红。"
          + (base.value === 0 || other.value === 0 ? "估值为零时无法计算折价率。" : "把一组年现金改为支撑报价所需金额，观察折价如何接近零。"),
      };
    },
  }],
]);

function Exercise({ lesson }: { lesson: Experiment }) {
  const initial = () => lesson.fields.map(([, value]) => String(value));
  const [inputs, setInputs] = useState(initial);
  const values = inputs.map(raw => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim()) ? Number(raw) : NaN);
  const result = lesson.compare(values);
  return <section className="lesson-exercise">
    <div className="le-head"><span>随课实验 · 教学假设</span>
      <button type="button" onClick={() => setInputs(initial())}>重置为课内示例</button></div>
    <h3>{lesson.title}</h3>
    <p>{lesson.hint} 修改后即时试算，不读取或写入资金档案。</p>
    <div className="le-fields">{lesson.fields.map(([label], i) =>
      <label key={label}>{label}<input type="text" inputMode={lesson === experiments.get("base-rates") ? "numeric" : "text"}
        autoComplete="off" maxLength={18} value={inputs[i]}
        onChange={e => setInputs(inputs.map((v, j) => i === j ? e.target.value : v))} /></label>
    )}</div>
    <div aria-live="polite" aria-atomic="true">
      {result ? <><div className="le-panels">{result.panels.map(panel =>
        <div className="le-panel" key={panel.title}><span>{panel.title}</span><strong>{panel.main}</strong>
          <dl>{panel.rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        </div>
      )}</div><p className="le-takeaway">{result.takeaway}</p></>
        : <p className="le-error">暂时无法计算。请填全数字并核对上方范围，负数可输入减号，百分比只填数值。</p>}
    </div>
  </section>;
}

export function LessonExperiment({ id }: { id: string }) {
  if (id === "peak-drawdown") return <DrawdownExercise />;
  const lesson = experiments.get(id);
  return lesson ? <Exercise key={id} lesson={lesson} /> : null;
}
