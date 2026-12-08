import assert from "node:assert/strict";
import test from "node:test";
import { encodeAuditCsv, frozenRows, rollingLast15, streamAuditCsv } from "./leagueAssetAudit";
import type { LeagueHistory } from "./leagueHistorySource";
import type { SleeperTransaction } from "./sleeper";

test("rolling qualification counts assets on both sides, not FAAB or a one-sided transfer", () => {
  const trade = (id: string, adds: Record<string, number>, drops: Record<string, number>, draft_picks: unknown[] = []): SleeperTransaction => ({
    transaction_id: id, type: "trade", status: "complete", created: 1, status_updated: 2000 + Number(id),
    roster_ids: [10, 11], adds, drops, draft_picks, waiver_budget: [{ sender: 11, receiver: 10, amount: 9 }],
  });
  const history: LeagueHistory = { chainComplete: true, rootLeagueId: "test", checkedAt: "", players: {},
    seasons: [{ complete: true, checkedAt: "", leagueId: "test", season: "2026", previousLeagueId: null, drafts: [], error: null,
      managers: [{ name: "Jack", ownerId: "1", rosterId: 10 }],
      trades: [trade("1", { "99": 11 }, { "99": 10 }), trade("2", { "99": 11 }, { "99": 10 },
        [{ season: "2027", round: 4, roster_id: 11, previous_owner_id: 11, owner_id: 10 }])],
    }],
  };
  const rows = rollingLast15(history, [10]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].transaction, "2");
  assert.match(String(rows[0].received), /original roster 11/);
});
test("frozen reports are separately selectable and CSV text cannot become a formula", () => {
  assert.equal(frozenRows("frozen-last-15")?.length, 45);
  assert.equal(frozenRows("constructor"), null);
  assert.match(encodeAuditCsv([{ note: '=x("quoted")', value: -5 }]), /"'=x\(""quoted""\)","-5"/);
});


test("large CSV streams preserve every asset row and proper escaping", async () => {
  const rows = Array.from({ length: 10_000 }, (_, i) => ({ id: i, label: 'Roster "A"', quote: 3457 }));
  assert.equal(await new Response(streamAuditCsv(rows)).text(), encodeAuditCsv(rows));
});
