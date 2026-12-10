const {
  LESSONS, TRACKS, levelOf, readLearningProgress, searchKnowledge, stages, stageProgress, studyProgress,
} = require("../../utils/shared.js");
const { readSetting, openLesson, copySource } = require("../../utils/platform.js");
const { beijingTime, readingView } = require("../../utils/view.js");

const byId = new Map(LESSONS.map(lesson => [lesson.id, lesson]));

Page({
  data: {
    tracks: [], track: "basics", query: "", searching: false, rows: [], results: [],
    mode: "map", outline: [], expanded: null, next: null,
    completed: 0, total: LESSONS.length,
    readings: [], readingLimit: 3, readingCount: 0, readingNote: "", checkedAt: "",
  },
  onShow() {
    const app = getApp();
    const market = app.market;
    if (app.studyStage) {
      const expanded = app.studyStage;
      app.studyStage = null;
      this.setData({ mode: "map", query: "", expanded });
      this.scrollStage = true;
    }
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
    const { nextId, completed, total } = studyProgress(progress);
    const next = completed < total ? byId.get(nextId) : null;
    const expanded = this.data.expanded ?? stages.find(stage => stage.ids.includes(nextId))?.id ?? "";
    const outline = stages.map(stage => {
      const status = stageProgress(stage.ids, progress);
      return {
        id: stage.id, title: stage.title, goal: stage.goal, practice: stage.practice,
        count: status.completed, total: status.total, percent: Math.round(100 * status.completed / status.total),
        lessons: stage.id === expanded ? stage.ids.map(id => summary(byId.get(id))) : [],
      };
    });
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
    const scroll = this.scrollStage && expanded;
    this.scrollStage = false;
    this.setData({
      tracks, searching, results, completed, total, outline, expanded, next: next ? summary(next) : null,
      rows: LESSONS.filter(item => item.track === this.data.track).map(summary),
      readings: readings.slice(0, this.data.readingLimit), readingCount: readings.length,
      checkedAt: beijingTime(info.readings?.checkedAt),
      readingNote: info.readingsWarning || (partial ? "部分来源暂未同步。" : ""),
      readingLoading: info.loading,
    }, () => {
      if (scroll) wx.pageScrollTo({ selector: "#stage-" + expanded, duration: 0 });
    });
  },
  search(event) { this.setData({ query: event.detail.value, readingLimit: 3 }); this.draw(); },
  clearSearch() { this.setData({ query: "", readingLimit: 3 }); this.draw(); },
  moreReadings() { this.setData({ readingLimit: this.data.readingLimit + 6 }); this.draw(); },
  setMode(event) { this.setData({ mode: event.currentTarget.dataset.mode }); },
  toggleStage(event) {
    const id = event.currentTarget.dataset.id;
    this.scrollStage = true;
    this.setData({ expanded: this.data.expanded === id ? "" : id });
    this.draw();
  },
  setTrack(event) { this.setData({ track: event.currentTarget.dataset.id }); this.clearSearch(); },
  openLab() { wx.navigateTo({ url: "/pages/lab/index" }); },
  openLesson, copySource,
});
