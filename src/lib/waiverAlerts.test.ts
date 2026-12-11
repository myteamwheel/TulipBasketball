import assert from "node:assert/strict";
import test from "node:test";
import { recentAvailableDrops } from "./waiverAlerts";
import type { SleeperTransaction } from "./sleeper";

const now = Date.parse("2026-12-11T18:00:00Z");
function move(id: string, options: Partial<SleeperTransaction> = {}): SleeperTransaction {
  return {
    transaction_id: id, type: "waiver", status: "complete", status_updated: now - 1000,
    created: now - 2000, roster_ids: [2], adds: null, drops: null, draft_picks: [], waiver_budget: [], ...options,
  };
}

test("recent-drop alerts retain releases, dedupe repeat drops and exclude players already claimed or traded", () => {
  const older = move("earlier", { status_updated: now - 60_000, drops: { ir: 12 } });
  const transactions = [
    older,
    move("newer", { drops: { ir: 4, claimed: 4, transferred: 4 }, adds: { transferred: 5 } }),
    move("pending", { status: "pending", drops: { pending: 3 } }),
    move("old", { status_updated: now - 8 * 86_400_000, drops: { old: 3 } }),
    move("future", { status_updated: now + 10_000, drops: { fake: 3 } }),
  ];
  const result = recentAvailableDrops(transactions, new Set(["claimed"]), now);
  assert.deepEqual(result, [{ sleeperId: "ir", rosterId: 4, transactionId: "newer", at: now - 1000 }]);
});
