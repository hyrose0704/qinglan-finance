const { LESSONS, TRACKS, levelOf, readLearningProgress, searchKnowledge } = require("../../utils/shared.js");
const { readSetting, openLesson } = require("../../utils/platform.js");

const byId = new Map(LESSONS.map(lesson => [lesson.id, lesson]));

Page({
  data: {
    tracks: [], track: "basics", query: "", searching: false, rows: [], results: [],
    completed: 0, total: LESSONS.length,
  },
  onShow() { this.draw(); },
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
    this.setData({
      tracks, searching, results, completed: Object.keys(progress).length,
      rows: LESSONS.filter(item => item.track === this.data.track).map(summary),
    });
  },
  search(event) { this.setData({ query: event.detail.value }); this.draw(); },
  clearSearch() { this.setData({ query: "" }); this.draw(); },
  setTrack(event) { this.setData({ track: event.currentTarget.dataset.id }); this.clearSearch(); },
  openLab() { wx.navigateTo({ url: "/pages/lab/index" }); },
  openLesson,
});
