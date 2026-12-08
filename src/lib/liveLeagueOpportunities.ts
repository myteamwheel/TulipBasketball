import { getAllCurrentRosterEntries } from "@/lib/queries";
import { computeMarketDataForPlayers } from "@/lib/metrics";
import { getCurrentSignalResults } from "@/lib/signalsEngine";
import { getFreshCurrentMarketMix } from "@/lib/currentMarket";
import { leagueAudit, type AuditRow } from "@/lib/leagueAssetAudit";
import { getVerifiedKtcRange, verifiedKtcArchive } from "@/lib/verifiedKtc";

function percent(value: number | null, anchor: number | undefined) {
  return value !== null && anchor && anchor > 0 ? Math.round((value / anchor - 1) * 1000) / 10 : null;
}

export async function liveLeagueOpportunities(): Promise<AuditRow[]> {
  const roster = await getAllCurrentRosterEntries();
  const ids = roster.map(entry => entry.playerId);
  const [market, signals, mix] = await Promise.all([
    computeMarketDataForPlayers(ids), getCurrentSignalResults(ids), getFreshCurrentMarketMix(ids),
  ]);
  const entries = new Map(leagueAudit.stints
    .filter(row => row.confirmed && typeof row.entry === "number" && row.transaction)
    .map(row => [`${row.roster_id}:${row.sleeper_id}:${row.transaction}`, row]));
  return roster.map(row => {
    const player = row.player;
    const tracked = market.get(row.playerId);
    const live = tracked && !tracked.isStale ? tracked.currentValue : null;
    const chart = verifiedKtcArchive.players[player.sleeperId];
    const range = chart ? getVerifiedKtcRange(chart.rows) : null;
    const high = Math.max(tracked?.recordedHigh?.value ?? 0, range?.high[1] ?? 0);
    const low = Math.min(tracked?.recordedLow?.value ?? Infinity, range?.low[1] ?? Infinity);
    const currentAt = tracked?.currentObservedAt ? Date.parse(tracked.currentObservedAt) : NaN;
    const recent = tracked?.sparkline.filter(point => currentAt - Date.parse(point.observedAt) <= 30 * 86400000).map(point => point.value) ?? [];
    const recentLow = recent.length >= 3 ? Math.min(...recent) : null;
    const recentHigh = recent.length >= 3 ? Math.max(...recent) : null;
    const recentRank = live !== null && recentLow !== null && recentHigh !== null && recentHigh > recentLow
      ? Math.round((live - recentLow) / (recentHigh - recentLow) * 100) : null;
    const signal = signals.get(row.playerId);
    const lastAcquisition = entries.get(`${row.manager.sleeperRosterId}:${player.sleeperId}:${row.sourceTransactionId}`);
    const entryPrice = lastAcquisition?.entry;
    const secondary = mix.get(row.playerId);
    return {
      team: row.manager.displayName, player: player.fullName, profile: row.playerId, position: player.position,
      current: live, current_date: tracked?.currentObservedAt ?? null, historical_high: high || null,
      historical_low: Number.isFinite(low) ? low : null, percent_from_high: percent(live, high),
      percent_above_low: percent(live, low), recent_position_pct: recentRank,
      change_7d_pct: tracked?.change7d ? Math.round(tracked.change7d.percent * 10) / 10 : null,
      recovery_from_recent_low_pct: percent(live, recentLow ?? undefined),
      at_record: live !== null && Number.isFinite(low) && high > low
        ? live >= high ? "At recorded high" : live <= low ? "At recorded low" : "Within recorded range" : "",
      entry_value: entryPrice ?? null, entry_range_pct: lastAcquisition?.acquisition_range_pct ?? null,
      gain_since_entry: live !== null && typeof entryPrice === "number" ? live - entryPrice : null,
      availability: player.status ?? null, secondary_value: secondary?.dynastyDealerValue ?? null,
      recommended_action: live !== null ? signal?.signal ?? "WATCH" : "WATCH",
      signal_confidence: live !== null ? signal?.confidence ?? "LOW" : "LOW",
      evidence: live !== null ? signal?.reasonCodes.map(reason => reason.detail).join(" · ") ?? "No signal available" : "Fresh KTC quote unavailable.",
      history: range ? "Dashboard + verified KTC chart" : "Dashboard observations",
    };
  });
}
