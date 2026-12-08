import { test } from "node:test";
import assert from "node:assert/strict";
import { fundScenario } from "../lib/fund-scenario.ts";

test("a shrinking premium can outweigh rising NAV, and the implied return breaks even", () => {
  const result = fundScenario(110,100,1,0.05,0,0,0);
  assert.ok(Math.abs(result.startingPremium - 0.1) < 1e-12);
  assert.equal(result.endNav,105);
  assert.ok(result.change < 0);
  assert.ok(Math.abs(fundScenario(110,100,1,result.breakEven,0,0,0).change) < 1e-12);
});

test("only the exposed sleeve receives the compounded FX effect, then costs apply", () => {
  const result = fundScenario(10,10,0.5,0.1,-0.1,0.01,0);
  assert.ok(Math.abs(result.endNav - 10 * 0.995 * 0.99) < 1e-12);
  assert.ok(Math.abs(fundScenario(10,10,0.5,result.breakEven,-0.1,0.01,0).change) < 1e-12);
  assert.equal(fundScenario(1,1,0,0,0,0,0).breakEven,null);
});

test("invalid NAV, impossible returns and singular assumptions stay unpriced", () => {
  for (const [index, value] of [[0,0],[1,0],[2,1.1],[3,-1.1],[4,-1],[5,1],[6,-1],[3,NaN]]) {
    const args = [10,10,1,0,0,0,0];
    args[index] = value;
    assert.equal(fundScenario(...args),null);
  }
});
