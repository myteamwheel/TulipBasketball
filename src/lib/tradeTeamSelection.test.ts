import test from "node:test";
import assert from "node:assert/strict";
import { resolveTradeTeam, tradeFinderCacheKey } from "./tradeTeamSelection";

test("selects a league team and rejects unknown team IDs", () => {
  const managers = [{ id: "orlando" }, { id: "jack" }];
  assert.equal(resolveTradeTeam(managers, "jack", "orlando"), "jack");
  assert.equal(resolveTradeTeam(managers, "unknown", "orlando"), "orlando");
  assert.equal(resolveTradeTeam(managers, undefined, "orlando"), "orlando");
});

test("team recommendations use separate cache entries", () => {
  assert.notEqual(tradeFinderCacheKey("jack"), tradeFinderCacheKey("orlando"));
});
