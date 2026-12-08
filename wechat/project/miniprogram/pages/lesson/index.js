const { LESSONS, TRACKS, levelOf, readLearningProgress } = require("../../utils/shared.js");
const { readSetting, writeSetting, copySource } = require("../../utils/platform.js");

const progressKey = "qinglan-learning-v1";
const experiments = {
  qdii: { mode: "currency", title: "QDII 汇率" },
  risk: { mode: "recovery", title: "亏损与回本" },
  fees: { mode: "compound", title: "复利与费用" },
  "active-arithmetic": { mode: "compound", title: "复利与费用" },
};

Page({
  data: { lesson: null, selected: -1, feedback: "" },
  onLoad(options) {
    const index = LESSONS.findIndex(item => item.id === options.id);
    const lesson = LESSONS[index];
    if (!lesson) return;
    const progress = readLearningProgress(readSetting(progressKey, {}));
    this.lesson = lesson;
    const next = LESSONS[index + 1];
    this.setData({
      lesson, level: levelOf(lesson), track: TRACKS[lesson.track],
      next: next?.id || "", nextTitle: next?.title || "",
      lab: experiments[lesson.id] || (lesson.track === "valuation" ? { mode: "valuation", title: "盈利与估值" } : null),
      sources: [lesson.source, ...(lesson.furtherReading || [])], passed: progress[lesson.id] === lesson.answer,
    });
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
