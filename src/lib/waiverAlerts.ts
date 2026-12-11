import type { SleeperTransaction } from "./sleeper";

export const DEFAULT_WAIVER_ALERT_KTC = 4_000;
export const WAIVER_DROP_WINDOW_DAYS = 7;
const weekMilliseconds = WAIVER_DROP_WINDOW_DAYS * 24 * 60 * 60 * 1_000;

export type WaiverAlert = {
  id: string;
  playerId: string;
  name: string;
  position: string;
  status: string | null;
  value: number;
  droppedAt: string;
  droppedBy: string;
  rosterId: number;
  pricedAt: string;
};

export type WaiverAlertFeed = {
  checkedAt: string;
  leagueId: string;
  primaryRosterId: number | null;
  alerts: WaiverAlert[];
  unpricedCount: number;
};

export function recentAvailableDrops(transactions: SleeperTransaction[], ownedIds: ReadonlySet<string>, now: number) {
  const latest = new Map<string, { sleeperId: string; rosterId: number; transactionId: string; at: number }>();
  for (const transaction of transactions) {
    const at = transaction.status_updated;
    if (transaction.status !== "complete" || !Number.isSafeInteger(at) || at > now || now - at > weekMilliseconds) continue;
    for (const [sleeperId, rosterId] of Object.entries(transaction.drops ?? {})) {
      // Trade legs also appear in drops. A matching add identifies a transfer.
      if (ownedIds.has(sleeperId) || transaction.adds?.[sleeperId] != null) continue;
      const previous = latest.get(sleeperId);
      if (!previous || previous.at < at) latest.set(sleeperId, { sleeperId, rosterId, transactionId: transaction.transaction_id, at });
    }
  }
  return [...latest.values()].sort((a, b) => b.at - a.at);
}
