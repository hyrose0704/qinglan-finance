import { test } from "node:test";
import assert from "node:assert/strict";
import { LESSONS, readLearningProgress } from "../lib/curriculum.ts";
import { stages, stageProgress, studyOrder, studyProgress } from "../lib/study-map.ts";
import { aggregateCandles, averageClose, bars, describeCandle, firstPrevious } from "../lib/candles.ts";
import { searchKnowledge } from "../lib/knowledge-search.ts";

test("the learning sequence covers every lesson once and previous answers skip only passed lessons", () => {
  assert.equal(new Set(stages.map(stage => stage.id)).size, stages.length);
  assert.equal(studyOrder.length, LESSONS.length);
  assert.deepEqual(new Set(studyOrder), new Set(LESSONS.map(lesson => lesson.id)));
  assert.ok(stages.every(stage => stage.goal && stage.practice && stage.ids.length));
  const old = readLearningProgress({ cash: 1, reserve: 2, missing: 0 });
  assert.equal(studyProgress(old).completed, 2);
  assert.equal(studyProgress(old).nextId, "goal-funding");
  const chart = stages.find(stage => stage.ids.includes("candle-basics"));
  assert.equal(stageProgress(chart.ids, old).nextId, "candle-basics");
  assert.equal(stageProgress(chart.ids, { "candle-basics": 0 }).nextId, "candle-shadows");
  const complete = Object.fromEntries(LESSONS.map(lesson => [lesson.id, lesson.answer]));
  assert.deepEqual(studyProgress(complete), { completed: LESSONS.length, total: LESSONS.length, nextId: studyOrder[0] });
});

test("beginner searches lead to the right entry and MACD does not match MacDonald", () => {
  for (const [query, id] of [["股票入门","stock-ownership"], ["最大回撤","peak-drawdown"], ["三季报","quarterly-periods"], ["黄金回购","gold-exit-price"], ["销售服务费","fund-share-class-cost"], ["Ｋ 线怎么看","candle-basics"],
    ["房价","housing-price-index"], ["以租养贷","housing-yield"], ["成交均价","housing-price-index"], ["收益贡献","return-contribution"], ["现金转换周期","cash-cycle-days"],
    ["换手率","volume-turnover"], ["上影线","candle-shadows"], ["三张报表","stock-statements"]]) {
    assert.equal(searchKnowledge(query)[0].lessonId, id, query);
  }
  assert.deepEqual(searchKnowledge("MACD").map(item => item.lessonId), ["macd"]);
});

test("body direction compares the open, daily return compares the prior close, wicks span the range", () => {
  const down = describeCandle(bars[0], firstPrevious);
  assert.equal(down.direction, "阴线");
  assert.equal(down.change.toFixed(2), "4.00");
  const up = describeCandle(bars[1], bars[0].close);
  assert.equal(up.direction, "阳线");
  assert.ok(up.change < 0);
  assert.equal(describeCandle(bars[2], bars[1].close).direction, "十字线");
  for (const row of bars) {
    const { body, upper, lower } = describeCandle(row, firstPrevious);
    assert.ok(Math.min(body, upper, lower) >= 0);
    assert.ok(Math.abs(body + upper + lower - row.high + row.low) < 1e-10);
  }
});

test("weekly candle uses first open, extremes, last close and total volume, MA5 needs five closes", () => {
  assert.deepEqual(aggregateCandles(bars.slice(0, 5)), { open: 10.8, high: 11.2, low: 9.91, close: 10.86, volume: 694 });
  assert.throws(() => aggregateCandles([]), RangeError);
  assert.equal(averageClose(bars, 3, 5), null);
  assert.equal(averageClose(bars, 4, 5).toFixed(3), "10.480");
  assert.equal(averageClose(bars, 5, 5), averageClose(bars.slice(1, 6), 4, 5));
});
