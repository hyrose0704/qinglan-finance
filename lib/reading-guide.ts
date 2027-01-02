import { LESSONS, type Lesson } from "./curriculum.ts";

export const readings = (lesson: Lesson) => [lesson.source, ...(lesson.furtherReading || [])];
export const byId = new Map(LESSONS.map(lesson => [lesson.id, lesson]));
export const sourceCount = new Set(LESSONS.flatMap(lesson => readings(lesson).map(r => r.url.split("#")[0]))).size;

export const paths = [
  { title:"从零开始，怎样看懂股票交易和 K 线？", goal:"先弄懂股价、市值和交易，再动手读单根 K 线，最后把成交量和趋势放在一起检验。", ids:["stock-ownership","stock-market-cap","stock-orders","stock-a-share","candle-basics","candle-shadows","candle-timeframes","gaps-adjustment","volume-turnover","peak-drawdown","trend-levels","breakout-check"] },
  { title:"第一次研究一家上市公司，从哪里下手？", goal:"从产品和客户读到报表，用估值和后续披露检验自己的判断。", ids:["stock-business","stock-statements","quarterly-periods","cash-conversion","cash-cycle-days","stock-multiples","peer-multiples","value-margin-of-safety","stock-thesis"] },
  { title: "发工资后，先留多少、再投多少？", goal: "列出近期支出、还款和保障缺口，最后把剩余资金放进压力情景。", ids: ["cash","reserve","goal-funding","debt-prepay","insurance-gap","portfolio-stress"] },
  { title: "房价和租金变化，会给家庭带来多少压力？", goal: "先核对首付和月供，再试算空置后的现金缺口，最后用同城成交数据检验有关房价的新闻。", ids: ["reserve","goal-funding","debt-prepay","housing-yield","inflation-base","macro-transmission","housing-price-index","forced-sale"] },
  { title: "我的组合涨跌主要来自哪笔持仓？", goal: "先把持仓折成同一种货币，再按期初权重计算各项贡献，最后比较基准与压力情景。", ids: ["stock-total-return","benchmark-map","fx-attribution","return-contribution","return-attribution","portfolio-stress"] },
  { title: "我持有纳指基金，为什么收益和指数不同？", goal: "先对齐基准和净值日期，再拆汇率、费用、场内溢价与持仓重合，并比较不同份额的到手回报。", ids: ["benchmark-map","qdii","fx-attribution","tracking-difference","etf-premium","index-lookthrough","fund-share-class-cost"] },
  { title: "黄金该占多少，国内金价为什么跟外盘不同？", goal: "读懂计量单位、实际利率和境内溢价，用回购报价算清到账金额，再看组合风险。", ids: ["gold","real-yields","gold-premium","gold-exit-price","covariance-allocation","portfolio-stress","rebalance-cashflows"] },
  { title: "一家 A 股公司值得什么价格？", goal: "先核对客户和现金，再按行业选估值方法，最后反推现价要求并给判断留余地。", ids: ["fisher-customer-evidence","cash-conversion","cash-cycle-days","buffett-owner-earnings","incremental-return-reinvestment","cycle-normalization","bank-book-value","implied-expectations","value-margin-of-safety"] },
  { title: "读晨报时，怎样判断一条政策究竟影响谁？", goal: "先找预期差，再看利率曲线、信用利差、融资和汇率。最后列出可能推翻解释的新证据。", ids: ["inflation-base","policy-surprise","yield-curve","credit-spreads","repo-liquidity","fx-attribution","thesis-review"] },
  { title: "追涨、套牢和回本，怎样少受情绪影响？", goal: "把成本、未来收益和现金需求分开，检查信号误报并记录下一次复核条件。", ids: ["mental-accounts","loss-reference","base-rates","narrative-price","forced-sale","review"] },
  { title: "为退休存钱，怎样检验计划？", goal: "从实际购买力倒推需要的本金，比较先跌和后跌，识别可能被迫变现的年份。", ids: ["real-return","retirement-capital","sequence-risk","forced-sale","rebalance-cashflows"] },
];

type Book = {
  title: string; author: string; aliases: string; access: string; guide: string; ids: string[];
  // Match a specific chapter or publisher listing among the linked lesson's sources.
  reference: string;
};

export const books: Book[] = [
  { title:"Portfolio Optimization", author:"Daniel P. Palomar", aliases:"投资组合优化 回撤 最大回撤 风险度量 drawdown", access:"作者开放教材", reference:"Palomar",
    guide:"阅读第 6.3 节的回撤定义。按日期画出峰值与当前价格，再用固定数量计算峰谷金额，最后核对这段经历是否会影响用款计划。", ids:["peak-drawdown","portfolio-stress"] },
  { title:"日本蜡烛图技术", author:"史蒂夫·尼森", aliases:"Steve Nison Japanese Candlestick Charting Techniques K线 蜡烛图", access:"出版社书目", reference:"Penguin Random House",
    guide:"先用单根图辨认开盘、收盘和影线，再把同一周的日线合并。读到形态判断时，写下要验证的条件，尝试找一个反例。", ids:["candle-basics","candle-shadows","candle-timeframes","breakout-check","signal-testing"] },
  { title:"聪明的投资者", author:"本杰明·格雷厄姆", aliases:"Benjamin Graham Intelligent Investor 市场先生", access:"出版社书目", reference:"HarperCollins",
    guide:"从第 8 章和第 20 章入手。先估计价值区间，再问市场报价允许你把盈利估错多少。配读巴菲特 1992、1993 年股东信。", ids:["value-margin-of-safety","implied-expectations"] },
  { title:"怎样选择成长股", author:"菲利普·费雪", aliases:"Philip Fisher Common Stocks and Uncommon Profits", access:"出版社目录", reference:"Wiley",
    guide:"选读第一部分第 2、3 章。把‘客户很忠诚’拆成续约、提价后流失和替代产品三个能核对的问题，再查财报。", ids:["fisher-customer-evidence","revenue-drivers","gross-margin"] },
  { title:"巴菲特致股东的信", author:"沃伦·巴菲特", aliases:"Warren Buffett Berkshire 股东信 护城河", access:"历年原信", reference:"1986",
    guide:"先读 1986 年信中的股东盈余附录，再对照 2007 年不同生意的资本需求和 2016 年回购讨论。把利润换算成股东可支配的现金。", ids:["buffett-owner-earnings","incremental-return-reinvestment","buyback-per-share-value"] },
  { title:"投资估值", author:"阿斯瓦斯·达摩达兰", aliases:"Damodaran Investment Valuation 达莫达兰", access:"作者章节讲义", reference:"第 11 章",
    guide:"第三版第 9、11、21 章分别处理盈利调整、增长和金融企业。第 26 章讨论如何从租金算出可用的现金。试着只改再投资回报，观察相同利润增速能否支持相同估值。", ids:["incremental-return-reinvestment","research-capitalization","dcf-equity-bridge","bank-book-value","housing-yield"] },
  { title:"投资最重要的事", author:"霍华德·马克斯", aliases:"Howard Marks The Most Important Thing", access:"出版社书目", reference:"哥伦比亚",
    guide:"围绕风险、周期和买入价格阅读。配读作者 2015 年备忘录，分别写出波动、永久损失和被迫卖出的触发条件。", ids:["forced-sale","cycle-normalization","value-margin-of-safety"] },
  { title:"The Little Book of Common Sense Investing", author:"约翰·博格", aliases:"John Bogle 常识投资小书 约翰博格的投资常识", access:"出版社试读", reference:"Wiley",
    guide:"读完公开的第 1 章后，用同一个基准比较主动基金的成本门槛和指数基金的长期跟踪差额。再按一只基金的不同份额，核对申购、持续持有及赎回成本。", ids:["active-arithmetic","fees","tracking-difference","fund-share-class-cost"] },
  { title:"漫步华尔街", author:"伯顿·马尔基尔", aliases:"Burton Malkiel A Random Walk Down Wall Street", access:"出版社书目", reference:"Norton",
    guide:"带着‘规则在扣费后还能持续有效吗’来读。配读夏普的主动管理算术，再检查样本、误报与基准选择。", ids:["active-arithmetic","base-rates","benchmark-map"] },
  { title:"思考，快与慢", author:"丹尼尔·卡尼曼", aliases:"Daniel Kahneman Thinking Fast and Slow 前景理论", access:"出版社书目", reference:"Penguin",
    guide:"关注基础概率、参考点和损失厌恶。配读 2002 年诺奖演讲，试着把一则高胜率宣传改写成每千次公告中的命中与误报次数。", ids:["base-rates","loss-reference"] },
  { title:"错误的行为", author:"理查德·塞勒", aliases:"Richard Thaler Misbehaving 泰勒 行为经济学", access:"出版社书目", reference:"Norton",
    guide:"配读作者诺奖演讲第 III 节。把工资、奖金、分红放回一张家庭总账，再检查原来的风险选择是否改变。", ids:["mental-accounts","debt-prepay","loss-reference"] },
  { title:"非理性繁荣", author:"罗伯特·席勒", aliases:"Robert Shiller Irrational Exuberance", access:"出版社书目", reference:"普林斯顿",
    guide:"配读 2013 年诺奖演讲。对照新闻时间与盈利修订，拆开业绩和估值倍数，思考价格为何也会影响后续报道。", ids:["narrative-price","earnings-expectations","thesis-review"] },
  { title:"Personal Finance", author:"Saylor 公开教材", aliases:"个人理财 家庭财务", access:"开放章节", reference:"4.3",
    guide:"从第 4.3 节的多期现金流读到住房融资、保障和退休。统一付款日期与购买力口径，分别试算收益下降和寿命延长。", ids:["goal-funding","debt-prepay","insurance-gap","retirement-capital"] },
  { title:"Principles of Macroeconomics", author:"Shapiro、MacDonald、Greenlaw", aliases:"宏观经济学原理 OpenStax", access:"开放章节", reference:"9.1",
    guide:"先读通胀指数的构造，再看货币政策与汇率。配读国家统计局的住宅价格表，试算成交结构和比较基期怎样影响报道里的涨幅。", ids:["inflation-base","policy-surprise","fx-attribution","housing-price-index"] },
  { title:"Principles of Finance", author:"Dahlquist、Knight", aliases:"金融学原理 OpenStax", access:"开放章节", reference:"10.3",
    guide:"从第 10 章利率与收益率曲线出发，分别改变无风险利率和信用利差，计算债券价格大约会变多少。再用第 19 章的现金转换周期，检查企业要垫多久的钱。", ids:["yield-curve","bond-risk","credit-spreads","cash-cycle-days"] },
  { title:"计算金融与金融计量入门", author:"Eric Zivot", aliases:"Introduction to Computational Finance and Financial Econometrics with R", access:"开放章节", reference:"Zivot",
    guide:"先用第 1.3 节算清两项资产各贡献多少涨跌，再读第 11.2 节，把相关系数由负改为正，观察同一持仓比例下的组合波动。", ids:["covariance-allocation","return-contribution","portfolio-stress"] },
];

export function bookSource(book: Book) {
  return readings(byId.get(book.ids[0])!).find(row => row.title.includes(book.reference))!;
}
