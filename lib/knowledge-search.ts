import { LESSONS, TRACKS } from "./curriculum.ts";
import { books, bookSource, readings } from "./reading-guide.ts";

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/k\s*线/g, "k线").replace(/\bp\s*\/?\s*e\b/g, "市盈率")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const RELATED: Record<string, string[]> = {
  汇率: ["qdii", "人民币", "外币"],
  应急: ["应急金", "预留"],
  定投: ["每月", "投入", "费用"],
  回本: ["亏损", "剩余", "下跌", "亏损回本"],
  分配: ["配置", "用款", "目标"],
  贷款: ["还款", "现金流"],
  市盈率: ["盈利倍数", "可比公司"],
  折现: ["dcf", "终值", "折现率"],
  自由现金流: ["资本开支", "经营现金流"],
  集中度: ["穿透", "成份", "权重"],
  超预期: ["预期", "指引"],
  美债: ["收益率曲线", "实际利率"],
  大a: ["沪深", "中证"],
  溢价: ["折溢价", "境内溢价"],
  降息: ["政策预期", "实际利率"],
  仓位: ["组合", "比例", "风险预算"],
  养老: ["退休", "提款"],
  房贷: ["提前还贷"],
  套牢: ["回本", "损失厌恶"],
  纳指: ["纳斯达克", "qdii"],
};

const CONCEPTS = ["应急金", "回本", "汇率", "毛利率", "市盈率", "集中度", "现金流", "自由现金流",
  "经营现金流", "终值", "折现", "超预期", "估值", "通胀", "购买力", "久期", "债券", "dcf", "eps", "fcff", "wacc"];
const COMMON_WORDS = new Set(["多少", "怎么", "什么", "如何", "应该", "才能"]);

const compact = (value: string) => normalize(value).replace(/ /g, "");
const concepts = ["黄金", "实际利率", "降息", "纳指", "房贷", "退休", "回购", "基准率", "跟踪误差", "溢价", "安全边际", "再平衡", "回撤", "股东盈余", "风险预算"];
const aliases: Record<string, string[]> = {
  "housing-yield": ["租金回报率", "租售比", "租金收益率", "以租养贷", "出租房现金流", "租金能抵月供吗"],
  "housing-price-index": ["房地产", "房价", "70城", "二手房", "房价指数", "房价怎么看", "以价换量", "成交均价", "房地产ETF"],
  "candle-basics": ["K线", "K线图", "K线怎么看", "怎么看K线", "蜡烛图", "阴阳线", "日本蜡烛图"],
  "return-contribution": ["持仓贡献", "收益贡献", "谁拖累了组合", "组合涨跌", "涨跌贡献"],
  "cash-cycle-days": ["现金转换周期", "现金循环周期", "回款天数", "存货周转天数", "应付账款周转天数"],
  "stock-ownership": ["股票", "股票入门", "股票基础", "股票是什么", "新手学股票"],
  risk: ["亏损回本", "回本", "亏损"],
  reserve: ["应急金", "备用金"], qdii: ["QDII汇率", "QDII"],
  "peer-multiples": ["市盈率", "PE"], "dcf-equity-bridge": ["DCF", "DCF终值"],
  "index-lookthrough": ["指数集中度", "持仓重合"], "bond-risk": ["债券久期"],
};

// Cache public course text only. A search never indexes a visitor's holdings or chat.
const index = LESSONS.map(lesson => {
  const passages = [...lesson.sections];
  if (lesson.track !== "basics") {
    const study = lesson.caseStudy;
    for (const [label, text] of [["条件", study.evidence], ["计算", study.calculation],
      ["解读", study.interpretation], ["复核", study.falsifier]]) {
      passages.push({ title: study.title + " · " + label, text });
    }
  }
  passages.push({ title: "动手练习", text: lesson.task });
  const tags = [...(lesson.keywords || []), ...(aliases[lesson.id] || [])].map(compact);
  const track = compact(TRACKS[lesson.track]);
  const shelf = books.filter(book => book.ids[0] === lesson.id)
    .map(book => ({ name: compact([book.title,book.author,book.aliases].join(" ")), book }));
  const references = readings(lesson).map(source => compact(source.title));
  const tokens = new Set([lesson.title, ...(lesson.keywords || []), ...passages.map(p => p.title + " " + p.text),
    ...readings(lesson).map(r => r.title), ...shelf.map(entry => entry.book.aliases)]
    .join(" ").toLowerCase().match(/[a-z][a-z0-9]+/g) || []);
  return { lesson, title: normalize(lesson.title), tags, track, tokens, shelf, references, goal: normalize(lesson.goal),
    passages: passages.map(section => ({ ...section, heading: normalize(section.title), body: normalize(section.text) })) };
});

export function searchKnowledge(input: string, limit = 3) {
  const query = normalize(input.slice(0, 160));
  if (query.length < 2) return [];
  const words = query.match(/[a-z0-9]{2,}|[\p{Script=Han}]{2,}/gu) || [];
  const terms = new Set<string>();
  for (const word of words) {
    if (/^[a-z0-9]+$/.test(word)) terms.add(word);
    else for (let i = 0; i < word.length - 1; i++) terms.add(word.slice(i, i + 2));
  }
  for (const [word, related] of Object.entries(RELATED)) {
    if (query.includes(word)) related.forEach(term => terms.add(term));
  }
  for (const term of COMMON_WORDS) terms.delete(term);
  const key = compact(query);
  const matched = [...CONCEPTS,...concepts].filter(term => query.includes(term));
  const specific = matched.filter(term => !matched.some(other => other !== term && other.includes(term)));
  // A standalone indicator such as MACD should not match an author's surname such as MacDonald.
  const exactWord = /^[a-z][a-z0-9]+$/.test(query) ? index.filter(row => row.tokens.has(query)) : [];
  const ranked = (exactWord.length ? exactWord : index).map(({lesson, title, passages, tags, track, shelf, references, goal}) => {
    const tagScore = tags.reduce((best, tag) => Math.max(best, tag === key ? 34 :
      tag.length >= 2 && key.includes(tag) ? Math.min(26, 6 + tag.length * 2) : tag.includes(key) ? 5 : 0), 0);
    const book = shelf.find(entry => entry.name.includes(key))?.book;
    const bookScore = book ? 38 : references.some(name => name.includes(key)) ? 16 : 0;
    const extra = Math.max(tagScore, track === key ? 14 : 0) + bookScore + (goal.includes(query) ? 4 : 0);
    const sections = passages.map(section => {
      const {heading, body} = section;
      const exact = (title.includes(query) ? 10 : 0) + (heading.includes(query) ? 6 : 0) + (body.includes(query) ? 3 : 0);
      const conceptScore = specific.reduce((sum, term) => sum + (title.includes(term) ? 8 : 0)
        + (heading.includes(term) ? 5 : 0) + (body.includes(term) ? 4 : 0), 0);
      const score = [...terms].reduce((sum, term) => sum + (title.includes(term) ? 5 : 0)
        + (heading.includes(term) ? 3 : 0) + (body.includes(term) ? 1 : 0), exact + conceptScore);
      return { ...section, score: score + extra };
    }).sort((a, b) => b.score - a.score);
    const reading = book && bookSource(book);
    return { lessonId: lesson.id, lessonTitle: lesson.title, source: lesson.source,
      reading: reading?.url !== lesson.source.url ? reading : undefined,
      heading: sections[0].title, text: sections[0].text, score: sections[0].score };
  });
  ranked.sort((a, b) => b.score - a.score);
  const cutoff = Math.max(4, ranked[0].score * 0.25);
  return ranked.filter(result => result.score >= cutoff).slice(0, Math.max(0, limit));
}
