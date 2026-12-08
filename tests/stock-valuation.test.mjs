import test from "node:test";
import assert from "node:assert/strict";
import { valuationNumber, earningsScenario, compareValue, gordonValue, dividendSensitivity } from "../lib/stock-valuation.ts";

test("blank and invalid assumptions stay missing while zero and shrinking dividends are explicit", () => {
  for (const raw of ["", "  ", "10股", "Infinity", "0x10", "NaN", "9".repeat(320)]) assert.equal(valuationNumber(raw), null);
  assert.equal(valuationNumber("0"), 0);
  assert.equal(valuationNumber(" -.5 "), -0.5);
});

test("year-end trailing multiple implies a price, break-even earnings and a signed holding change", () => {
  assert.deepEqual(earningsScenario(2, 15, 40, 12.5), { value: 30, requiredEps: 40 / 15, percent: -25, impact: -125 });
  assert.equal(earningsScenario(4, 15, 40, 0).impact, null);
  assert.equal(earningsScenario(4, 15, 40, 0).percent, 50);
});

test("missing market prices and nonpositive EPS cannot masquerade as a full loss", () => {
  assert.deepEqual(earningsScenario(2, 10, null, 50), { value: 20, requiredEps: null, percent: null, impact: null });
  for (const eps of [null, -2, 0, Infinity]) {
    assert.deepEqual(earningsScenario(eps, 10, 40, 50), { value: null, requiredEps: 4, percent: null, impact: null });
  }
  assert.equal(earningsScenario(2, 0, 40, 50).requiredEps, null);
  assert.deepEqual(compareValue(30, 0, 3), { percent: null, impact: null });
});

test("Gordon grows the last annual regular dividend once and permits a sustainable decline", () => {
  assert.equal(gordonValue(2, 10, 5), 42);
  assert.equal(gordonValue(2, 10, 0), 20);
  assert.ok(Math.abs(gordonValue(2, 10, -5) - 1.9 / 0.15) < 1e-10);
  for (const args of [[0,10,1], [null,10,1], [2,10,null], [2,0,-1], [2,10,-100], [2,10,10], [2,10,11]]) {
    assert.equal(gordonValue(...args), null);
  }
});

test("sensitivity reprices D1, rejects divergent cells and centers on the input", () => {
  const matrix = dividendSensitivity(2, 6, 5);
  assert.equal(matrix[1].cells[1].value, gordonValue(2, 6, 5));
  assert.equal(matrix[0].cells[2].value, null);
  assert.equal(matrix[2].cells[0].value, gordonValue(2, 7, 4));
});
