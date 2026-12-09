const { LESSONS, TRACKS, levelOf, readLearningProgress, searchKnowledge } = require("../../utils/shared.js");
const { readSetting, openLesson, copySource } = require("../../utils/platform.js");
const { beijingTime, readingView } = require("../../utils/view.js");

const byId = new Map(LESSONS.map(lesson => [lesson.id, lesson]));

Page({
  data: {
    tracks: [], track: "basics", query: "", searching: false, rows: [], results: [],
    completed: 0, total: LESSONS.length,
    readings: [], readingLimit: 3, readingCount: 0, readingNote: "", checkedAt: "",
  },
  onShow() {
    const market = getApp().market;
    this.stopMarket?.();
    this.stopMarket = market.subscribe(() => this.draw());
    void market.refresh();
  },
  onHide() { this.stopMarket?.(); },
  onUnload() { this.onHide(); },
  draw() {
    const progress = readLearningProgress(readSetting("qinglan-learning-v1", {}));
    const done = item => progress[item.id] === item.answer;
    const summary = item => ({
      id: item.id, title: item.title, minutes: item.minutes, done: done(item),
      level: levelOf(item), topic: TRACKS[item.track],
    });
    const query = this.data.query.trim();
    const searching = query.length >= 2;
    const tracks = Object.entries(TRACKS).map(([id, title]) => {
      const lessons = LESSONS.filter(item => item.track === id);
      return { id, title, total: lessons.length, completed: lessons.filter(done).length };
    });
    const results = searching ? searchKnowledge(query, 12).map(hit => ({
      ...summary(byId.get(hit.lessonId)), heading: hit.heading, text: hit.text,
    })) : [];
    const info = getApp().market.snapshot();
    const terms = searching ? query.toLowerCase().split(/\s+/) : [];
    const readings = (info.readings?.items || []).map(readingView).filter(item => {
      const keywords = byId.get(item.lessonId)?.keywords || [];
      const text = [item.title, item.source, item.guide, item.lessonTitle, ...keywords].join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    });
    const partial = info.readings?.sources.some(source => source.status === "unavailable");
    this.setData({
      tracks, searching, results, completed: Object.keys(progress).length,
      rows: LESSONS.filter(item => item.track === this.data.track).map(summary),
      readings: readings.slice(0, this.data.readingLimit), readingCount: readings.length,
      checkedAt: beijingTime(info.readings?.checkedAt),
      readingNote: info.readingsWarning || (partial ? "部分来源暂未同步。" : ""),
      readingLoading: info.loading,
    });
  },
  search(event) { this.setData({ query: event.detail.value, readingLimit: 3 }); this.draw(); },
  clearSearch() { this.setData({ query: "", readingLimit: 3 }); this.draw(); },
  moreReadings() { this.setData({ readingLimit: this.data.readingLimit + 6 }); this.draw(); },
  setTrack(event) { this.setData({ track: event.currentTarget.dataset.id }); this.clearSearch(); },
  openLab() { wx.navigateTo({ url: "/pages/lab/index" }); },
  openLesson, copySource,
});
