import test from "node:test";
import assert from "node:assert/strict";
import { resolveTradeTeam, tradeFinderCacheKey, tradeSnapshotIsReusable } from "./tradeTeamSelection";

test("selects a league team and rejects unknown team IDs", () => {
  const managers = [{ id: "orlando" }, { id: "jack" }];
  assert.equal(resolveTradeTeam(managers, "jack", "orlando"), "jack");
  assert.equal(resolveTradeTeam(managers, "unknown", "orlando"), "orlando");
  assert.equal(resolveTradeTeam(managers, undefined, "orlando"), "orlando");
});

test("team recommendations use separate cache entries", () => {
  assert.notEqual(tradeFinderCacheKey("jack"), tradeFinderCacheKey("orlando"));
});


test("a trade snapshot expires when league inputs refresh or market data ages out", () => {
  const hour = 3_600_000;
  const now = 100 * hour;
  const settings = { now, latestRefreshStartedAt: now - 3 * hour, marketMaxAgeMs: 26 * hour };
  const current = { computedAt: now - hour, marketAt: now - 2 * hour, marketStale: false };
  assert.equal(tradeSnapshotIsReusable(current, settings), true);
  assert.equal(tradeSnapshotIsReusable(current, { ...settings, latestRefreshStartedAt: now - 30_000 }), false);
  assert.equal(tradeSnapshotIsReusable({ ...current, marketAt: now - 27 * hour }, settings), false);
  assert.equal(tradeSnapshotIsReusable({ ...current, marketStale: true }, settings), false);
  assert.equal(tradeSnapshotIsReusable({ ...current, computedAt: now - 30_000, marketStale: true }, settings), true);
});
