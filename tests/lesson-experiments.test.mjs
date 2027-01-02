import test from "node:test";
import assert from "node:assert/strict";
import { goalFunding, goldSale, housingMix, rentalCashFlow, withdrawalPath, signalEvidence, safetyMargin } from "../lib/lesson-experiments.ts";

test("rental cash outflow, debt reduction and price changes reconcile without counting principal twice", () => {
  const sample = [3000000, 5000, 1, 7000, 24000, 36000, 0];
  const flat = rentalCashFlow(...sample);
  assert.deepEqual(flat, { collected: 55000, operating: 48000, afterDebt: -12000, marketChange: 0,
    grossYield: 0.02, netYield: 0.016, equityChange: 12000 });
  const down = rentalCashFlow(...sample.with(6, -1));
  assert.equal(down.afterDebt, flat.afterDebt);
  assert.equal(down.equityChange, -18000);
  assert.equal(down.equityChange, down.afterDebt + sample[4] + down.marketChange);
  assert.equal(rentalCashFlow(...sample.with(1, 4500)).afterDebt, -17500);
  assert.equal(rentalCashFlow(...sample.with(2, 12)).operating, -7000);
  for (const [index, value] of [[0, 0], [2, 13], [3, -5], [4, NaN], [5, Infinity], [6, -101]]) {
    assert.equal(rentalCashFlow(...sample.with(index, value)), null);
  }
});

test("a changing mix of neighbourhoods can reverse the sign of the observed price change", () => {
  const example = housingMix(20, 50, -2, -2);
  assert.deepEqual([example.before, example.current, example.fixed], [14000, 19600, 13720]);
  assert.ok(Math.abs(example.observedRate - 0.40) < 1e-12 && Math.abs(example.fixedRate + 0.02) < 1e-12);
  const same = housingMix(20, 20, -5, 4);
  assert.equal(same.observedRate, same.fixedRate);
  for (const bad of [[-1, 20, 0, 0], [10, 101, 0, 0], [10, 20, -100, 0], [10, 20, 0, NaN]]) {
    assert.equal(housingMix(...bad), null);
  }
});

test("gold sale applies the quoted bid and separately charged fixed fee once", () => {
  assert.deepEqual(goldSale(10, 702, 20, 7200), { net: 7000, pnl: -200, breakEven: 722 });
  assert.equal(goldSale(10, 722, 20, 7200).pnl, 0);
  assert.deepEqual(goldSale(0.5, 700, 0, 300), { net: 350, pnl: 50, breakEven: 600 });
  for (const args of [[0, 702, 20, 7200], [10, 0, 20, 7200], [10, NaN, 20, 7200],
    [10, 702, -1, 7200], [10, 702, 20, -1], [Number.MAX_VALUE, 702, 0, 7200]]) {
    assert.equal(goldSale(...args), null);
  }
});

test("goal deposits occur at month end and cover zero, tiny or negative rates", () => {
  const result = goalFunding(120000, 50000, 36, 0.2, 1850);
  assert.equal(result.required.toFixed(2), "1777.23");
  assert.equal(goalFunding(120000, 50000, 36, 0, 1850).gap, -3400);
  assert.equal(goalFunding(100, 100, 1, -10, 10).required, 10);
  assert.equal(goalFunding(10, 100, 3, 0, 0).required, 0);
  assert.ok(Math.abs(goalFunding(12, 0, 12, 1e-13, 1).required - 1) < 1e-12);
  for (const months of [0, 1.5, 601]) assert.equal(goalFunding(10, 0, months, 0, 0), null);
  assert.equal(goalFunding(10, 0, 2, -100, 0), null);
});

test("withdrawal order matters only with cash flows and exhausted accounts cannot borrow", () => {
  assert.equal(withdrawalPath(100, 10, -20, 25).balance, 77.5);
  assert.equal(withdrawalPath(100, 10, 25, -20).balance, 82);
  assert.equal(withdrawalPath(100, 0, -20, 25).balance, withdrawalPath(100, 0, 25, -20).balance);
  const empty = withdrawalPath(10, 8, -50, 100);
  assert.equal(empty.balance, 0);
  assert.equal(empty.unmet, 11);
  assert.equal(withdrawalPath(1, 1, -100, 20).unmet, 2);
  assert.equal(withdrawalPath(1, 1, -101, 20), null);
});

test("conditional frequency uses all triggers, distinguishes zero from undefined and checks the sample", () => {
  const result = signalEvidence(1000, 100, 80, 180);
  assert.equal(result.posterior, 80 / 260);
  assert.equal(result.recall, 0.8);
  assert.equal(result.falsePositiveRate, 0.2);
  assert.equal(result.correctNegatives, 720);
  assert.equal(signalEvidence(1000, 100, 80, 80).posterior, 0.5);
  assert.equal(signalEvidence(5, 0, 0, 1).posterior, 0);
  assert.equal(signalEvidence(5, 5, 0, 0).posterior, null);
  assert.equal(signalEvidence(5, 0, 0, 1).recall, null);
  for (const row of [[0,0,0,0],[10,4,5,1],[10,4,1,7],[10,3,1.5,2]]) assert.equal(signalEvidence(...row), null);
});

test("safety discount and price change have different denominators", () => {
  const result = safetyMargin(28, 4, 10);
  assert.equal(result.value, 40);
  assert.equal(result.breakEvenCash, 2.8);
  assert.ok(Math.abs(result.discount - 0.30) < 1e-12);
  assert.ok(Math.abs(result.priceChange - 12 / 28) < 1e-12);
  assert.equal(safetyMargin(28, 3, 12).value, 25);
  assert.equal(safetyMargin(28, 0, 10).discount, null);
  assert.equal(safetyMargin(28, 0, 10).priceChange, -1);
  for (const row of [[0,4,10],[28,4,0],[28,-1,10],[NaN,1,1]]) assert.equal(safetyMargin(...row), null);
});
