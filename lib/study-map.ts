import { LESSONS } from "./curriculum.ts";

export const stages = [
  {
    id: "money", title: "算清自己能投多少钱",
    goal: "从收入、支出、负债和用钱日期出发，分清近期要用的钱与能承受波动的长期资金。",
    practice: "写下未来三年的大额开支、最早用款日和应急金缺口。用出租房案例试算空置两个月要补多少现金。扣完预留后，还有多少钱能长期投入？最多能接受亏损多少元？",
    ids: ["cash", "reserve", "goal-funding", "debt-prepay", "housing-yield", "insurance-gap", "risk"],
  },
  {
    id: "shares", title: "理解股票和交易",
    goal: "弄清一股代表多少所有权，公司融资、分红和交易撮合怎样影响你拿到的回报。",
    practice: "选一只熟悉的 A 股，查总股本和股价，算出市值。找一次分红公告，用持有 100 股演算除息前后的股票市值和现金。",
    ids: ["stock-ownership", "stock-market-cap", "stock-issuance", "stock-total-return", "stock-orders", "stock-a-share", "stock-index"],
  },
  {
    id: "read-chart", title: "从一根 K 线读到量价图",
    goal: "先分清开盘、最高、最低、收盘和昨收，再看日线怎样合成周线，成交量与换手率分别衡量什么。",
    practice: "打开一只股票的日线，记下昨收和今天四个价格。独立判断阴阳和涨跌，算出实体与影线，再核对复权设置和成交量。用五天收盘价标出先出现的峰和后续的谷，算出 100 股从峰到谷的市值变化。",
    ids: ["candle-basics", "candle-shadows", "candle-timeframes", "gaps-adjustment", "volume-turnover", "peak-drawdown"],
  },
  {
    id: "test-chart", title: "检验趋势和技术指标",
    goal: "从一段价格记录提出假设，学习均线、MACD 和 RSI 的算法、滞后与误报。",
    practice: "在图上选一个疑似突破的位置，遮住之后的行情。提前写下观察期限、确认条件和失效条件，再揭开后面的走势，记录哪里判断错了。",
    ids: ["trend-levels", "breakout-check", "moving-averages", "macd", "rsi", "base-rates", "signal-testing"],
  },
  {
    id: "business", title: "读懂公司如何赚钱",
    goal: "把客户、竞争、产品价格和成本连到三张报表，判断利润能否转成现金，以及再投入是否值得。",
    practice: "选一家能讲清产品的公司，读年报、半年报和三季报。用同口径累计数还原第三季度，再各用一句话解释收入、毛利率和经营现金流的变化，用同行的存货、回款和付款天数，检查资金占用有何不同。",
    ids: ["stock-business", "stock-statements", "quarterly-periods", "revenue-drivers", "gross-margin", "cash-conversion", "cash-cycle-days", "fisher-customer-evidence", "buffett-owner-earnings", "incremental-return-reinvestment", "research-capitalization"],
  },
  {
    id: "value", title: "估算价值，读出市场预期",
    goal: "从每股盈利和估值倍数进到现金流折现，用不同情景检验价格隐含的增长要求。",
    practice: "给同一家公司写下谨慎、基准和乐观三组盈利与估值假设。算出价格区间，列出最影响结果的变量，以及下次财报要核对的数据。",
    ids: ["stock-multiples", "earnings-expectations", "peer-multiples", "cycle-normalization", "bank-book-value", "buyback-per-share-value", "dcf-equity-bridge", "implied-expectations", "value-margin-of-safety", "stock-thesis"],
  },
  {
    id: "funds", title: "看穿指数与基金持仓",
    goal: "从直接持股走到一篮子资产，分清指数、场内成交价、基金净值、汇率和费用。",
    practice: "找出一只持有基金的合同基准、计价货币和前十大持仓。查同一基金 A、C 份额的费用表，比较同样本金持有不同天数的到手金额。用同一段日期算出各持仓对组合涨跌的贡献，再比较基金与基准，列出仍缺的资料。",
    ids: ["fees", "fund-share-class-cost", "benchmark-map", "index-lookthrough", "active-arithmetic", "tracking-difference", "etf-premium", "qdii", "fx-attribution", "return-contribution", "return-attribution"],
  },
  {
    id: "economy", title: "把宏观政策连到债券、股票和黄金",
    goal: "沿着通胀、利率、融资成本与汇率，追踪一条消息影响现金流、折现率和人民币金价的条件。",
    practice: "从晨报挑一条政策消息，写下预期、实际变化和可能受影响的持仓。用两个指标检验自己的解释。选一座城市，分别核对新房和二手房的同比与环比。用同一天的境内金价与回购价试算到账金额。",
    ids: ["real-return", "inflation-base", "bond-risk", "real-yields", "yield-curve", "credit-spreads", "repo-liquidity", "policy-surprise", "macro-transmission", "housing-price-index", "gold", "gold-premium", "gold-exit-price"],
  },
  {
    id: "allocation", title: "把单项投资放回整个组合",
    goal: "结合资金期限、持仓重合度和共同下跌的情景，建立自己的仓位限制与再平衡规则。",
    practice: "写下各类资产的目标比例与允许偏差。假设股票和黄金同时下跌，算出损失金额，检查是否会影响第一阶段列出的用款计划。",
    ids: ["diversify", "covariance-allocation", "portfolio-stress", "staged-investing", "rebalance-cashflows", "retirement-capital", "sequence-risk", "forced-sale"],
  },
  {
    id: "review", title: "形成自己的投资规则",
    goal: "识别追涨、锚定成本和选择性看证据的习惯。用可检验的记录复盘每次决策。",
    practice: "完成一页投资原则。写清目标、投资范围、研究步骤、单项仓位上限、重新评估条件与复盘日期。下次复盘时对照原始判断，记录修改理由。",
    ids: ["mental-accounts", "loss-reference", "narrative-price", "thesis-review", "review"],
  },
];

const answers = new Map(LESSONS.map(lesson => [lesson.id, lesson.answer]));
export const studyOrder = stages.flatMap(stage => stage.ids);

export function stageProgress(ids: string[], progress: Record<string, number>) {
  const remaining = ids.filter(id => !answers.has(id) || progress[id] !== answers.get(id));
  return { nextId: remaining[0] || ids[0], completed: ids.length - remaining.length, total: ids.length };
}

export function studyProgress(progress: Record<string, number>) {
  return stageProgress(studyOrder, progress);
}
