import assert from "node:assert/strict";
import test from "node:test";
import { rosterCutPlan, selectedCutCost, type ActiveTradeRoster } from "./tradeRosterCuts";

const roster: ActiveTradeRoster = {
  active: 5,
  ownedIds: ["starter", "a", "b", "unpriced", "c", "taxi"],
  players: [
    { id: "starter", name: "Starter", position: "QB", starter: true, value: 100 },
    { id: "a", name: "A", position: "TE", starter: false, value: 700 },
    { id: "b", name: "B", position: "WR", starter: false, value: 1100 },
    { id: "c", name: "C", position: "RB", starter: false, value: 1250 },
    { id: "unpriced", name: "Unpriced", position: "RB", starter: false, value: null },
  ],
};

test("subtracts active outgoing players, preserves taxi accounting, and never counts incoming picks as roster spots", () => {
  const plan = rosterCutPlan(roster, [{ id: "a", assetType: "player" }, { id: "taxi", assetType: "player" }],
    [{ id: "pick", assetType: "pick" }, { id: "in", assetType: "player" }], 4);
  assert.equal(plan.afterTrade, 5);
  assert.equal(plan.required, 1);
  assert.deepEqual(plan.suggested, ["b"]);
  assert.equal(selectedCutCost(plan, ["b"]), 1100);
  assert.equal(selectedCutCost(plan, ["c"]), 1250);
  assert.equal(selectedCutCost(plan, ["a"]), null);
  assert.equal(selectedCutCost(plan, ["unpriced"]), null);
  assert.equal(selectedCutCost(plan, []), null);
});

test("an empty cut list has zero cost when the trade fits", () => {
  const plan = rosterCutPlan(roster, [{ id: "a", assetType: "player" }], [], 4);
  assert.equal(plan.required, 0);
  assert.equal(selectedCutCost(plan, []), 0);
});
