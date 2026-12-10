const { LESSONS, TRACKS, levelOf, readLearningProgress, stages } = require("../../utils/shared.js");
const { readSetting, writeSetting, copySource } = require("../../utils/platform.js");
const { candleView } = require("../../utils/candle-view.js");

const progressKey = "qinglan-learning-v1";
const experiments = {
  qdii: { mode: "currency", title: "QDII 汇率" },
  risk: { mode: "recovery", title: "亏损与回本" },
  fees: { mode: "compound", title: "复利与费用" },
  "active-arithmetic": { mode: "compound", title: "复利与费用" },
};

Page({
  data: { lesson: null, selected: -1, feedback: "", chart: null },
  onLoad(options) {
    const lesson = LESSONS.find(item => item.id === options.id);
    if (!lesson) return;
    const progress = readLearningProgress(readSetting(progressKey, {}));
    this.lesson = lesson;
    const stage = stages.find(item => item.ids.includes(lesson.id));
    const position = stage.ids.indexOf(lesson.id) + 1;
    const endOfStage = position === stage.ids.length;
    const nextStage = stages[stages.indexOf(stage) + 1];
    const nextId = endOfStage ? nextStage?.ids[0] : stage.ids[position];
    const next = LESSONS.find(item => item.id === nextId);
    this.setData({
      lesson, level: levelOf(lesson), track: TRACKS[lesson.track],
      stage, position, endOfStage, nextStageTitle: nextStage?.title || "",
      chart: lesson.id === "candle-basics" ? candleView(false, 0) : null,
      next: next?.id || "", nextTitle: next?.title || "",
      lab: experiments[lesson.id] || (lesson.track === "valuation" ? { mode: "valuation", title: "盈利与估值" } : null),
      sources: [lesson.source, ...(lesson.furtherReading || [])], passed: progress[lesson.id] === lesson.answer,
    });
  },
  showMap() {
    getApp().studyStage = this.data.stage.id;
    wx.switchTab({ url: "/pages/learn/index" });
  },
  toggleChart() {
    const id = this.lesson.id;
    const index = id === "moving-averages" ? 4 : id === "candle-shadows" ? 2 : 0;
    this.setData({ chart: this.data.chart ? null : candleView(id === "candle-timeframes", index) });
  },
  period(event) {
    const { chart } = this.data;
    const weekly = event.currentTarget.dataset.period === "week";
    if (weekly === chart.weekly) return;
    const index = weekly ? Math.floor(chart.index / 5) : chart.index * 5;
    this.setData({ chart: candleView(weekly, index) });
  },
  selectBar(event) {
    const index = Number(event.currentTarget.dataset.index);
    const { chart } = this.data;
    if (chart.columns[index]) this.setData({ chart: candleView(chart.weekly, index) });
  },
  moveClose(event) {
    const { weekly, index } = this.data.chart;
    this.setData({ chart: candleView(weekly, index, Number(event.detail.value)) });
  },
  resetBar() {
    const { weekly, index } = this.data.chart;
    this.setData({ chart: candleView(weekly, index) });
  },
  answer(event) {
    const { lesson } = this;
    const selected = Number(event.currentTarget.dataset.answer);
    if (!lesson || !Number.isInteger(selected) || selected < 0 || selected >= lesson.options.length) return;
    if (selected !== lesson.answer) {
      this.setData({ selected, feedback: "这次没选对。" + lesson.explanation + " 可以再答一次。" });
      return;
    }
    const saved = writeSetting(progressKey, { ...readLearningProgress(readSetting(progressKey, {})), [lesson.id]: selected });
    this.setData({ selected, passed: saved || this.data.passed,
      feedback: "答对了。" + lesson.explanation + (saved ? "" : " 当前设备未能保存答题进度。") });
  },
  next() { wx.redirectTo({ url: "/pages/lesson/index?id=" + encodeURIComponent(this.data.next) }); },
  openLab() {
    if (this.data.lab) wx.navigateTo({ url: "/pages/lab/index?mode=" + this.data.lab.mode });
  },
  goPlan() { wx.switchTab({ url: "/pages/plan/index" }); },
  copySource,
});
