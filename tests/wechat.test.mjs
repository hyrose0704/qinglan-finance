import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { buildMorningEdition } from "../lib/morning-brief.ts";
import { buildWeChatProject } from "../scripts/build-wechat.mjs";

const require = createRequire(import.meta.url);
const parent = realpathSync(tmpdir());
const output = mkdtempSync(join(parent, "qinglan-wechat-"));
const runtime = join(output, "miniprogram");
const include = file => require(join(runtime, file));

before(async () => buildWeChatProject(output));
after(() => {
  const resolved = realpathSync(output);
  if (dirname(resolved) === parent && basename(resolved).startsWith("qinglan-wechat-")) {
    rmSync(resolved, { recursive: true, force: true });
  }
});

function sampleArchive() {
  const day = (date, close, change) => ({ date, close, open: close, low: close, high: close, change });
  const edition = buildMorningEdition({
    now: Date.parse("2026-11-20T01:10:00Z"), domestic: null,
    domesticHistory: [day("2026-11-18", 810.79, null), day("2026-11-19", 801.93, -1.09)],
    spot: [], dxy: [], nasdaq: [], news: [], sources: [],
  });
  return { version: 1, editions: [edition] };
}

function sampleReadings() {
  const checkedAt = "2026-11-20T03:00:00.000Z";
  const article = {
    title: "Gold price study", url: "https://www.bis.org/publ/gold.htm", source: "国际清算银行",
    publishedAt: "2026-11-18T00:00:00.000Z", firstSeenAt: "2026-11-19T00:00:00.000Z",
    lessonId: "gold-premium", guide: "对照国内外金价与汇率。",
  };
  return {
    version: 1, checkedAt, sources: [{ source: article.source, status: "ok", lastSuccessAt: checkedAt }],
    items: [article, {
      ...article, title: "Later publication", url: "https://www.bis.org/publ/later.htm",
      publishedAt: "2026-11-19T23:00:00.000Z", firstSeenAt: checkedAt,
    }],
  };
}

test("WeChat builds every tab, shares lessons and validates market sources without browser URL or Intl globals", () => {
  const manifest = include("app.json");
  for (const { pagePath } of manifest.tabBar.list) assert.ok(manifest.pages.includes(pagePath));
  for (const page of manifest.pages) {
    for (const ext of ["js", "json", "wxml"]) assert.ok(existsSync(join(runtime, page + "." + ext)));
  }
  const module = { exports: {} };
  const js = readFileSync(join(runtime, "utils/shared.js"), "utf8");
  runInNewContext(js, { module, exports: module.exports, Intl: undefined, URL: undefined });
  const shared = module.exports;
  const archive = sampleArchive();
  const cutoff = Date.parse("2026-11-20T02:00:00Z");
  assert.equal(shared.readBriefArchive(archive, cutoff).editions.length, 1);
  archive.editions[0].movements[0].url = "https://www.sge.com.cn@other.example/";
  assert.equal(shared.readBriefArchive(archive, cutoff).editions.length, 0);
  assert.ok(shared.LESSONS.length >= 21);
  assert.equal(shared.searchKnowledge("QDII 汇率")[0].lessonId, "qdii");
  const beforeClose = Date.parse("2026-11-20T21:59:00Z");
  const catalog = { checkedAt: new Date(beforeClose).toISOString(), rows: [
    ["AAPL", "Apple", "stock", [["2026-11-19", 100], ["2026-11-20", 110, "2026-11-19"]]],
  ] };
  assert.equal(shared.readCatalog(catalog, beforeClose)[0].closes["2026-11-20"], undefined);
  assert.equal(shared.readCatalog(catalog, beforeClose + 60000)[0].closes["2026-11-20"], 110);
  const readings = shared.readReadings(sampleReadings(), beforeClose);
  const cards = shared.briefInsights(shared.EMPTY_PROFILE, archive.editions[0], new Map(), new Map(), null);
  assert.equal(shared.matchBriefReadings(readings, archive.editions[0], cards).size, 1);
});

test("WeChat learning finds authors and books, explains retries and keeps earlier progress", () => {
  const shared = include("utils/shared.js");
  const key = "qinglan-learning-v1";
  const saved = new Map([[key, JSON.stringify({ cash: 1 })]]);
  let copied = "", destination = "";
  const wx = {
    getStorageSync: name => saved.get(name),
    setStorageSync: (name, value) => saved.set(name, value),
    setClipboardData: ({ data }) => { copied = data; },
    navigateTo: ({ url }) => { destination = url; },
    switchTab: ({ url }) => { destination = url; },
    pageScrollTo: ({ selector }) => { destination = selector; },
  };
  const platform = { exports: {} };
  runInNewContext(readFileSync(join(runtime, "utils/platform.js"), "utf8"), { module: platform, wx });
  const market = {
    snapshot: () => ({ readings: sampleReadings() }),
    subscribe(listener) { listener(); return () => {}; },
    refresh() {},
  };
  const app = { market };
  function loadPage(name) {
    let page;
    runInNewContext(readFileSync(join(runtime, "pages", name, "index.js"), "utf8"), {
      wx, getApp: () => app, Page: value => { page = value; },
      require: file => file.endsWith("/platform.js") ? platform.exports : include(file.replace("../../", "")),
    });
    page.setData = (values, done) => { Object.assign(page.data, values); done?.(); };
    return page;
  }
  const tap = dataset => ({ currentTarget: { dataset } });
  const learn = loadPage("learn");
  learn.onShow();
  assert.equal(learn.data.tracks.length, Object.keys(shared.TRACKS).length);
  assert.equal(learn.data.mode, "map");
  assert.equal(learn.data.next.id, shared.studyProgress({ cash: 1 }).nextId);
  assert.equal(learn.data.completed, 1);
  learn.search({ detail: { value: "GOLD study" } });
  assert.equal(learn.data.readings.length, 1);
  const reading = learn.data.readings[0];
  assert.match(reading.lessonTitle, /国内每克金价/);
  learn.copySource(tap({ url: reading.url }));
  assert.equal(copied, sampleReadings().items[0].url);
  for (const term of ["博格", "A Random Walk Down Wall Street", "跟踪误差"]) {
    learn.search({ detail: { value: term } });
    const expected = term === "跟踪误差" ? "tracking-difference" : "active-arithmetic";
    assert.ok(learn.data.results.some(row => row.id === expected && row.level), term);
  }
  learn.search({ detail: { value: "组合" } });
  assert.ok(learn.data.results.length > 3 && learn.data.results.length <= 12);
  learn.setTrack(tap({ id: "funds" }));
  assert.equal(learn.data.searching, false);
  assert.ok(learn.data.rows.some(item => item.level === "深入"));

  const lesson = loadPage("lesson");
  lesson.onLoad({ id: "tracking-difference" });
  const content = lesson.data.lesson;
  assert.equal(lesson.data.level, "深入");
  assert.ok(lesson.data.sources.length > 1);
  lesson.copySource(tap({ url: lesson.data.sources[1].url }));
  assert.equal(copied, content.furtherReading[0].url);
  lesson.openLab();
  assert.equal(destination, "");
  lesson.answer(tap({ answer: (content.answer + 1) % content.options.length }));
  assert.ok(lesson.data.feedback.includes(content.explanation));
  assert.deepEqual(JSON.parse(saved.get(key)), { cash: 1 });
  lesson.answer(tap({ answer: content.answer }));
  learn.onShow();
  assert.equal(learn.data.completed, 2);
  assert.equal(learn.data.tracks.find(t => t.id === "funds").completed, 1);
  assert.deepEqual(JSON.parse(saved.get(key)), { cash: 1, [content.id]: content.answer });
  const valuation = loadPage("lesson");
  valuation.onLoad({ id: "peer-multiples" });
  valuation.openLab();
  assert.equal(destination, "/pages/lab/index?mode=valuation");

  const chart = loadPage("lesson");
  chart.onLoad({ id: "candle-basics" });
  assert.equal(chart.data.chart.direction, "阴线");
  assert.equal(chart.data.chart.change, "+4.00%");
  chart.moveClose({ detail: { value: 1080 } });
  assert.equal(chart.data.chart.direction, "十字线");
  assert.equal(chart.data.chart.shape.bodyHeight, 0);
  chart.resetBar();
  assert.equal(chart.data.chart.close, "10.40");
  chart.selectBar(tap({ index: 1 }));
  assert.equal(chart.data.chart.previous, "10.40");
  assert.equal(chart.data.chart.direction, "阳线");
  assert.equal(chart.data.chart.changeTone, "down");
  chart.period(tap({ period: "week" }));
  assert.equal(chart.data.chart.columns.length, 3);
  assert.equal(chart.data.chart.close, "10.86");
  assert.equal(chart.data.chart.volume, 694);
  const moving = loadPage("lesson");
  moving.onLoad({ id: "moving-averages" });
  moving.toggleChart();
  assert.match(moving.data.chart.average, /10\.480 元/);
  moving.moveClose({ detail: { value: 1081 } });
  assert.match(moving.data.chart.average, /10\.470 元/);
  assert.equal(chart.data.next, chart.data.stage.ids[1]);
  chart.answer(tap({ answer: chart.data.lesson.answer }));
  chart.showMap();
  assert.equal(destination, "/pages/learn/index");
  learn.onShow();
  assert.equal(destination, "#stage-" + chart.data.stage.id);
  const stage = learn.data.outline.find(item => item.id === chart.data.stage.id);
  assert.equal(stage.count, 1);
  assert.equal(stage.lessons[0].done, true);
  const boundary = loadPage("lesson");
  boundary.onLoad({ id: shared.stages[0].ids.at(-1) });
  assert.equal(boundary.data.next, shared.stages[1].ids[0]);
});

test("native brief and editor format matched gold, pending NAV, privacy and explicitly confirmed zero", () => {
  const { editionView, number } = include("utils/view.js");
  const { EMPTY_PROFILE, createProfileDraft, saveProfileDraft } = include("utils/shared.js");
  assert.equal(number(1234.5678, 4), "1,234.5678");
  const edition = sampleArchive().editions[0];
  const empty = createProfileDraft(EMPTY_PROFILE);
  assert.ok(Object.values(empty).every(value => value === ""));
  const partial = saveProfileDraft({ ...empty, goldGrams: "10", fundUnits: "300" }, EMPTY_PROFILE);
  const view = editionView(edition, partial, false);
  assert.equal(view.impact.amount, "−¥88.60");
  assert.equal(view.impact.subtotal, true);
  assert.match(view.impact.rows[0].perUnit, /−8.86 元\/克/);
  assert.equal(view.impact.rows[1].amount, "待补行情");
  assert.equal(editionView(edition, partial, true).impact, null);
  const zero = saveProfileDraft({ ...empty, goldGrams: "10", fundUnits: "0" }, EMPTY_PROFILE);
  assert.equal(editionView(edition, zero, false).impact.subtotal, false);
  assert.equal(createProfileDraft(zero).fundUnits, "0");
});

test("WeChat can compare the property ETF in privacy mode without fetching a portfolio catalogue", async () => {
  const { createMarketStore } = include("utils/market-store.js");
  const { editionView } = include("utils/view.js");
  const { EMPTY_PROFILE } = include("utils/shared.js");
  const archive = sampleArchive();
  const issue = archive.editions[0];
  const checkedAt = "2026-11-20T01:30:00.000Z";
  const series = ["sh512200", "sh000300"].map((symbol, index) => ({
    symbol, collectedAt: checkedAt, closes: { "2026-11-18": 100, "2026-11-19": index ? 102 : 99 },
  }));
  const requests = [];
  const market = createMarketStore({ marketBase: "https://example.com/", brief: archive }, async url => {
    requests.push(url);
    return { checkedAt, series };
  }, () => null, () => {});
  await Promise.all([market.refreshChina(), market.refreshChina()]);
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/china-radar\.json\?/);
  const result = editionView(issue, { ...EMPTY_PROFILE, positions: [{ symbol: "sh512200", units: 1234 }] }, true, market.snapshot());
  assert.ok(result.insights.every(row => !row.private));
  const card = result.insights.find(row => row.lessonId === "housing-price-index");
  assert.match(card.observation, /−1.00%.*\+2.00%.*−3.00 个百分点/);
  assert.ok(card.lessonTitle && card.practiceTitle && card.practiceLessonId === "housing-yield");
});

test("WeChat uses dated public quotes locally, respects the reading cutoff and hides private analysis", async () => {
  const { createMarketStore } = include("utils/market-store.js");
  const { editionView } = include("utils/view.js");
  const { EMPTY_PROFILE } = include("utils/shared.js");
  const archive = sampleArchive();
  const { checkedAt } = sampleReadings();
  const files = {
    brief: archive, readings: sampleReadings(),
    "fx-history": { checkedAt, rates: { "2026-11-18": 7, "2026-11-19": 6.9 } },
    catalog: { checkedAt, rows: [
      ["AAPL", "Apple", "stock", [["2026-11-18", 100], ["2026-11-19", 110, "2026-11-18"]]],
    ] },
  };
  const saved = new Map();
  const requests = [];
  const request = async url => {
    requests.push(url);
    return files[url.split("/").at(-1).split(".")[0]];
  };
  const create = () => createMarketStore({ marketBase: "https://example.com/", brief: archive }, request,
    key => saved.get(key), (key, value) => saved.set(key, value));
  const market = create();
  await Promise.all([market.refresh(), market.refreshPrices()]);
  const profile = { ...EMPTY_PROFILE, positions: [
    { symbol: "AAPL", name: "私人标的", currency: "USD", kind: "stock", units: 10 },
  ] };
  const edition = archive.editions[0];
  const view = editionView(edition, profile, false, market.snapshot());
  const position = view.insights.find(item => item.title.includes("私人标的"));
  assert.match(position.observation, /590\.00/);
  assert.ok(position.lessonTitle);
  const gold = view.insights.find(item => item.lessonId === "gold-premium");
  assert.equal(gold.reading.title, "Gold price study");
  assert.doesNotMatch(JSON.stringify(view), /Later publication/);
  const masked = editionView(edition, profile, true, market.snapshot());
  assert.ok(masked.insights.length && masked.insights.every(item => !item.private));
  assert.doesNotMatch(JSON.stringify(masked), /私人标的|590\.00|AAPL/);
  assert.doesNotMatch(JSON.stringify([requests, [...saved.values()]]), /私人标的|AAPL/);
  assert.equal(create().snapshot().readings.items.length, 2);
  files.readings = null;
  await market.refresh(true);
  assert.equal(market.snapshot().readings.items.length, 2);
  assert.ok(market.snapshot().readingsWarning);
});

test("WeChat sync isolates guest and account drafts and requires review of the current cloud revision", async () => {
  const storageMap = new Map();
  const storage = { getItem: key => storageMap.get(key) || null, setItem: (key, value) => storageMap.set(key, value) };
  const { EMPTY_PROFILE } = include("utils/shared.js");
  const { createProfileStore } = include("utils/profile-store.js");
  const id = "65900e69-1868-4016-8c55-970ad766639e";
  const config = { url: "https://demo.supabase.co", publishableKey: "test-public-key" };
  const profile = grams => ({ ...EMPTY_PROFILE, goldGrams: grams, filledFields: ["goldGrams"] });
  const row = (grams, revision) => ({ profile: profile(grams), revision, updated_at: "2026-11-20T01:00:00Z" });
  let remote = row(20, 1);
  const positions = [{ symbol: "QQQ", name: "QQQ", kind: "etf", currency: "USD", units: 3, cost: 100, manualPrice: null, bucket: "equity" }];
  remote.profile.positions = positions;
  let offline = false;
  const writes = [];
  const password = "test-only-private-input";
  const request = async (url, options) => {
    assert.ok(url.startsWith(config.url + "/"));
    if (url.includes("grant_type=password")) {
      assert.equal(options.data.password, password);
      return { user: { id, email: "test@example.com" }, access_token: "fixture-access", refresh_token: "fixture-refresh", expires_in: 3600 };
    }
    assert.equal(options.headers.Authorization, "Bearer fixture-access");
    if (offline) throw Error("离线");
    if (url.includes("/rpc/")) {
      writes.push(options.data);
      assert.equal(options.data.p_expected_user_id, id);
      if (options.data.p_expected_revision !== remote.revision) throw Object.assign(Error("conflict"), { code: "QF409" });
      remote = { ...row(0, remote.revision + 1), profile: options.data.p_profile };
      return remote;
    }
    if (url.includes("/rest/v1/")) return [remote];
    return null;
  };

  const store = createProfileStore(config, storage, request);
  await store.restore();
  const guest = store.editBase();
  assert.ok(await store.save(profile(7), guest));
  assert.ok(await store.signIn("test@example.com", password));
  assert.equal(store.snapshot().profile.goldGrams, 20);
  assert.equal(await store.save(profile(70), guest), false);
  assert.equal(writes.length, 0);
  assert.ok(![...storageMap.values()].some(value => value.includes(password)));

  offline = true;
  assert.ok(await store.save(profile(15), store.editBase()));
  assert.equal(store.snapshot().phase, "offline");
  assert.ok(store.snapshot().hasPending);
  remote = row(30, 2);
  offline = false;
  const restarted = createProfileStore(config, storage, request);
  await restarted.restore();
  assert.equal(restarted.snapshot().phase, "conflict");
  assert.equal(restarted.snapshot().profile.goldGrams, 15);
  assert.deepEqual(restarted.snapshot().profile.positions, positions);
  assert.equal(restarted.snapshot().remoteRevision, 2);
  remote = row(35, 3);
  await restarted.refresh();
  assert.equal(await restarted.keepLocal(2), false);
  assert.equal(remote.profile.goldGrams, 35);
  assert.ok(await restarted.keepLocal(3));
  assert.equal(remote.revision, 4);
  assert.equal(remote.profile.goldGrams, 15);
  assert.deepEqual(remote.profile.positions, positions);
  assert.ok(await restarted.signOut());
  assert.equal(restarted.snapshot().profile.goldGrams, 7);
  assert.equal(restarted.snapshot().profile.positions, undefined);
});
