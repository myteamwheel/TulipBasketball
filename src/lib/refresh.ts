import { retryDatabasePressure } from "@/lib/databasePressure";
import { recordDataHealth } from "@/lib/dataHealth";
import { preserveTradePrices } from "@/lib/preserveTradePrices";
import { syncLeagueHistory } from "@/lib/leagueHistory";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncSleeperState } from "@/lib/sync/sleeperSync";
import { REFRESH_STALE_MS, SLEEPER_LEAGUE_ID } from "@/lib/config";
import { getLeague, getTradedPicks } from "@/lib/sleeper";
import { persistSignalsForRun } from "@/lib/signalsEngine";
import {
  refreshLiveMarketSources,
  type MarketSourceStatus,
  type DraftPickMarketValue,
} from "@/lib/marketSources";
import { fetchDraftPickMarketState } from "@/lib/pickMarket";
import {
  canonicalizeKtcRunTimestamps,
  refreshFullKtcUniverse,
} from "@/lib/fullKtcUniverse";
import {
  refreshFootballUsageData,
  type FootballSyncResult,
} from "@/lib/footballSync";
import {
  refreshWeeklyProjections,
  recordDailyExportSnapshot,
  type ProjectionRefreshResult,
} from "@/lib/weeklyProjection";
import { recordAuditSnapshot, type AuditSnapshotData } from "@/lib/audit";
import { refreshTradeFinderCache } from "@/lib/tradeFinder";

const VISIBLE_SOURCES = new Set(["KTC", "DYNASTY_DEALER"]);
const REFRESH_LOCK_KEY = 731521527;

export interface RefreshRunView {
  runId: string;
  status: "RUNNING" | "SUCCESS" | "PARTIAL_FAILURE" | "FAILED";
  startedAt: string;
  finishedAt: string | null;
  requestedSources: string[];
  sleeperSyncOk: boolean | null;
  ktcSyncOk: boolean | null;
  draftPickMarketOk: boolean | null;
  draftPickMarketStale: boolean | null;
  draftPickMarketSourceUpdatedAt: string | null;
  rosterChangesCount: number;
  playersRefreshed: number;
  ktcPlayersStored: number;
  ktcFlagged: number;
  mappingWarningsCount: number;
  transactionsRecorded: number;
  marketObservationsStored: number;
  consensusPlayersStored: number;
  marketSourceStatuses: MarketSourceStatus[];
  errors: { source: string; message: string }[];
}

function parseJsonArray(value: string | null): unknown[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseSummary(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function visibleStatuses(value: unknown): MarketSourceStatus[] {
  return Array.isArray(value)
    ? (value as MarketSourceStatus[]).filter((row) => VISIBLE_SOURCES.has(row.source))
    : [];
}

function toView(run: {
  id: string;
  status: string;
  startedAt: Date;
  finishedAt: Date | null;
  requestedSources: string;
  sleeperSyncOk: boolean | null;
  ktcSyncOk: boolean | null;
  rosterChangesCount: number;
  playersRefreshed: number;
  mappingWarnings: string | null;
  errors: string | null;
  summary: string | null;
}): RefreshRunView {
  const summary = parseSummary(run.summary);
  const mappingWarnings = parseJsonArray(run.mappingWarnings);
  const errors = (parseJsonArray(run.errors) as { source: string; message: string }[])
    .filter(error => !error.source.toLowerCase().includes("statsguy"));
  const statuses = visibleStatuses(summary.marketSourceStatuses);
  const ktc = statuses.find((s) => s.source === "KTC");
  const rawDraft = summary.draftPickMarket;
  const draft =
    rawDraft && typeof rawDraft === "object" && !Array.isArray(rawDraft)
      ? (rawDraft as { sourceUpdatedAt?: unknown; stale?: unknown })
      : null;
  const draftError = errors.some((error) => error.source === "draft_pick_market");
  const draftStale = draft && typeof draft.stale === "boolean" ? draft.stale : null;

  return {
    runId: run.id,
    status: run.status as RefreshRunView["status"],
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    requestedSources: parseJsonArray(run.requestedSources)
      .map(String)
      .filter((source) => Boolean(source) && source.toLowerCase() !== "statsguy"),
    sleeperSyncOk: run.sleeperSyncOk,
    ktcSyncOk: run.ktcSyncOk,
    draftPickMarketOk: draftStale !== null ? !draftStale : draftError ? false : null,
    draftPickMarketStale: draftStale,
    draftPickMarketSourceUpdatedAt:
      typeof draft?.sourceUpdatedAt === "string" ? draft.sourceUpdatedAt : null,
    rosterChangesCount: run.rosterChangesCount,
    playersRefreshed: run.playersRefreshed,
    ktcPlayersStored: Number(summary.ktcPlayersStored ?? ktc?.rowsStored ?? 0),
    ktcFlagged: Number(summary.ktcFlagged ?? 0),
    mappingWarningsCount: Number(summary.mappingWarningsCount ?? mappingWarnings.length),
    transactionsRecorded: Number(summary.transactionsRecorded ?? 0),
    marketObservationsStored: Number(summary.marketObservationsStored ?? 0),
    consensusPlayersStored: Number(summary.consensusPlayersStored ?? 0),
    marketSourceStatuses: statuses,
    errors,
  };
}

async function expireStaleRefreshRuns() {
  const cutoff = new Date(Date.now() - REFRESH_STALE_MS);
  const stale = await prisma.refreshRun.findMany({
    where: {
      status: "RUNNING",
      startedAt: { lt: cutoff },
      league: { sleeperId: SLEEPER_LEAGUE_ID },
    },
    select: { id: true, errors: true },
  });
  for (const run of stale) {
    const errors = parseJsonArray(run.errors) as { source: string; message: string }[];
    errors.push({
      source: "refresh",
      message: "Refresh exceeded the stale-run timeout and was closed.",
    });
    await prisma.refreshRun.update({
      where: { id: run.id },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        errors: JSON.stringify(errors),
      },
    });
  }
}

export async function isRefreshLocked() {
  await expireStaleRefreshRuns();
  return !!(await prisma.refreshRun.findFirst({
    where: { status: "RUNNING", league: { sleeperId: SLEEPER_LEAGUE_ID } },
    orderBy: { startedAt: "desc" },
  }));
}

export async function getRefreshRun(runId: string) {
  const run = await prisma.refreshRun.findUnique({ where: { id: runId } });
  return run ? toView(run) : null;
}

export async function getLatestRefreshRun() {
  const run = await prisma.refreshRun.findFirst({
    where: { league: { sleeperId: SLEEPER_LEAGUE_ID } },
    orderBy: { startedAt: "desc" },
  });
  return run ? toView(run) : null;
}

export async function getLatestSuccessfulRefreshRun() {
  const run = await prisma.refreshRun.findFirst({
    where: { status: "SUCCESS", league: { sleeperId: SLEEPER_LEAGUE_ID } },
    orderBy: { startedAt: "desc" },
  });
  return run ? toView(run) : null;
}

export async function getLatestSuccessfulSleeperSyncTime() {
  const run = await prisma.refreshRun.findFirst({
    where: { sleeperSyncOk: true, league: { sleeperId: SLEEPER_LEAGUE_ID } },
    orderBy: { startedAt: "desc" },
    select: { finishedAt: true, startedAt: true },
  });
  return (run?.finishedAt ?? run?.startedAt)?.toISOString() ?? null;
}

export async function getLatestKtcObservationTime() {
  const obs = await prisma.ktcObservation.findFirst({
    where: { validationStatus: "VALID" },
    orderBy: { observedAt: "desc" },
    select: { observedAt: true },
  });
  return obs?.observedAt.toISOString() ?? null;
}

export async function startRefresh(): Promise<{ runId: string }> {
  await expireStaleRefreshRuns();
  const sleeperLeague = await getLeague(SLEEPER_LEAGUE_ID).catch(() => null);
  const run = await prisma.$transaction(
    async (tx) => {
      const lockRows = await tx.$queryRaw<Array<{ locked: boolean }>>`
        SELECT pg_try_advisory_xact_lock(${REFRESH_LOCK_KEY}) AS locked
      `;
      if (!lockRows[0]?.locked)
        throw new Error("A refresh is already being started. Please wait.");
      const existing = await tx.refreshRun.findFirst({
        where: { status: "RUNNING", league: { sleeperId: SLEEPER_LEAGUE_ID } },
      });
      if (existing)
        throw new Error("A refresh is already in progress. Please wait for it to finish.");

      const league = await tx.league.upsert({
        where: { sleeperId: SLEEPER_LEAGUE_ID },
        update: {},
        create: {
          sleeperId: SLEEPER_LEAGUE_ID,
          name: sleeperLeague?.name ?? "Dynasty Boys",
          season: sleeperLeague?.season ?? "unknown",
          format: "Superflex, 0.5 PPR, no TE premium",
          settings: "{}",
        },
      });
      const requestedSources = [
        "sleeper",
        "football_usage",
        "ktc",
        "full_ktc_universe",
        "dynasty_dealer",
        "consensus",
        "draft_pick_market",
        "traded_pick_ownership",
        "weekly_projections",
        "daily_export_snapshot",
        "audit_snapshot",
      ];
      return tx.refreshRun.create({
        data: {
          leagueId: league.id,
          requestedSources: JSON.stringify(requestedSources),
          status: "RUNNING",
        },
      });
    },
    { timeout: 20_000 },
  );

  try {
    after(() => executeRefresh(run.id));
  } catch {
    void executeRefresh(run.id);
  }
  return { runId: run.id };
}

async function executeRefresh(runId: string) {
  const errors: { source: string; message: string }[] = [];
  let sleeperSyncOk = false;
  let ktcSyncOk: boolean | null = false;
  let fullKtcUniverseOk = false;
  let rosterChangesCount = 0;
  let playersRefreshed = 0;
  let transactionsRecorded = 0;
  let ktcPlayersStored = 0;
  let ktcFlagged = 0;
  let mappingWarnings: { sleeperId: string; name: string; reason: string }[] = [];
  let marketSourceStatuses: MarketSourceStatus[] = [];
  let marketObservationsStored = 0;
  let consensusPlayersStored = 0;
  let footballUsage: FootballSyncResult | null = null;
  let projectionRefresh: ProjectionRefreshResult | null = null;
  let exportSnapshot: { snapshotDate: string; counts: Record<string, number> } | null = null;
  let auditSnapshot: AuditSnapshotData | null = null;
  let fullKtcUniverse: {
    matched: number;
    committed: number;
    marketRowsStored: number;
    sourceUpdatedAt: string;
    canonicalized: number;
    duplicatesRejected: number;
  } | null = null;
  let draftPickMarket: {
    rows: DraftPickMarketValue[];
    sourceUpdatedAt: string;
    stale: boolean;
  } | null = null;
  let tradedPickOwnership: {
    rows: Awaited<ReturnType<typeof getTradedPicks>>;
    observedAt: string;
  } | null = null;

  try {
    const result = await syncSleeperState(runId);
    sleeperSyncOk = true;
    rosterChangesCount = result.rosterChangesCount;
    playersRefreshed = result.playersRefreshed;
    mappingWarnings = result.mappingWarnings;
    transactionsRecorded = result.transactionsRecorded;
  } catch (error) {
    errors.push({
      source: "sleeper",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  if (sleeperSyncOk) {
    try {
      footballUsage = await refreshFootballUsageData(runId);
    } catch (error) {
      errors.push({
        source: "football_usage",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  try {
    const market = await refreshLiveMarketSources(runId);
    // Preserve diagnostic feeds in run history instead of silently dropping
    // them after they have already fetched and written observations.
    marketSourceStatuses = market.statuses.filter((status) =>
      VISIBLE_SOURCES.has(status.source),
    );
    marketObservationsStored = market.marketObservationsStored;
    consensusPlayersStored = market.consensusPlayersStored;
    const ktc = marketSourceStatuses.find((status) => status.source === "KTC");
    ktcSyncOk = ktc?.ok ?? false;
    ktcPlayersStored = ktc?.rowsStored ?? 0;
    for (const status of marketSourceStatuses) {
      if (status.enabled && !status.ok) {
        errors.push({ source: status.source.toLowerCase(), message: status.message });
      }
    }
  } catch (error) {
    ktcSyncOk = false;
    errors.push({
      source: "market",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  if (ktcSyncOk) {
    try {
      const canonical = await canonicalizeKtcRunTimestamps(runId);
      const universe = await refreshFullKtcUniverse(runId);
      fullKtcUniverse = { ...universe, ...canonical };
      fullKtcUniverseOk = true;
      ktcPlayersStored = Math.max(ktcPlayersStored, universe.matched);
      marketObservationsStored += universe.marketRowsStored;
    } catch (error) {
      errors.push({
        source: "full_ktc_universe",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  ktcFlagged = await prisma.ktcObservation.count({
    where: { refreshRunId: runId, validationStatus: "FLAGGED" },
  });

  try {
    const picks = await fetchDraftPickMarketState();
    draftPickMarket = {
      rows: picks.rows,
      sourceUpdatedAt: picks.sourceUpdatedAt,
      stale: picks.stale,
    };
    if (picks.stale) {
      errors.push({
        source: "draft_pick_market",
        message: `Draft-pick board is ${(picks.ageMs / 3600000).toFixed(1)}h old.`,
      });
    }
  } catch (error) {
    errors.push({
      source: "draft_pick_market",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    tradedPickOwnership = {
      rows: await getTradedPicks(SLEEPER_LEAGUE_ID),
      observedAt: new Date().toISOString(),
    };
  } catch (error) {
    errors.push({
      source: "traded_pick_ownership",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    const remaining = await prisma.player.findMany({
      where: {
        ownershipIntervals: {
          some: {
            validTo: null,
            manager: {
              isActive: true,
              league: { sleeperId: SLEEPER_LEAGUE_ID },
            },
          },
        },
        OR: [
          { mappingStatus: { not: "MAPPED" } },
          {
            ktcObservations: {
              none: { refreshRunId: runId, validationStatus: "VALID" },
            },
          },
        ],
      },
      select: {
        sleeperId: true,
        fullName: true,
        mappingStatus: true,
      },
    });
    const merged = [
      ...mappingWarnings,
      ...remaining.map((player) => ({
        sleeperId: player.sleeperId,
        name: player.fullName,
        reason:
          player.mappingStatus !== "MAPPED"
            ? "No live KTC mapping after this refresh."
            : "No valid KTC value was stored for this rostered player in the current refresh; league market ranks remain provisional.",
      })),
    ];
    mappingWarnings = [
      ...new Map(merged.map((warning) => [warning.sleeperId, warning])).values(),
    ];
  } catch (error) {
    errors.push({
      source: "mapping",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  if (sleeperSyncOk || marketObservationsStored > 0) {
    try {
      await persistSignalsForRun(runId);
    } catch (error) {
      errors.push({
        source: "signals",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  try {
    projectionRefresh = await refreshWeeklyProjections(runId);
  } catch (error) {
    errors.push({
      source: "projections",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    await refreshTradeFinderCache();
  } catch (error) {
    errors.push({ source: "trade_finder_cache", message: error instanceof Error ? error.message : String(error) });
  }

  try {
    exportSnapshot = await recordDailyExportSnapshot(runId);
  } catch (error) {
    errors.push({
      source: "export_snapshot",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  // A failed trusted secondary is visible but does not invalidate a successful
  // Sleeper/KTC refresh; its values are excluded from that run's consensus.
  const trustedOptionalFailures = marketSourceStatuses.filter(
    (s) =>
      s.enabled &&
      s.source === "DYNASTY_DEALER" &&
      !s.ok,
  ).length;
  const footballUsageOk = !sleeperSyncOk || footballUsage !== null;
  const draftFresh = !!draftPickMarket && !draftPickMarket.stale;
  const pickOwnershipOk = !!tradedPickOwnership;
  const projectionSourceHealthy =
    projectionRefresh?.sourceStatuses.some(
      (source) => source.ok && source.rows >= 25,
    ) ?? false;
  const projectionClassifiedCount = projectionRefresh
    ? projectionRefresh.projected +
      projectionRefresh.excluded +
      projectionRefresh.skippedAlreadyPlayed
    : 0;
  const projectionsOk =
    projectionRefresh !== null &&
    projectionSourceHealthy &&
    projectionClassifiedCount > 0;
  if (projectionRefresh && !projectionSourceHealthy) {
    errors.push({
      source: "projections",
      message:
        "Weekly projection refresh completed without a healthy external projection source; results are not decision-grade.",
    });
  }
  if (projectionRefresh && projectionClassifiedCount === 0) {
    errors.push({
      source: "projections",
      message:
        "Weekly projection refresh classified zero rostered skill players; results are not decision-grade.",
    });
  }
  let leagueHistory = null;
  try { leagueHistory = await syncLeagueHistory(); }
  catch (error) { errors.push({ source: "league_history", message: error instanceof Error ? error.message : String(error) }); }

  const exportSnapshotOk = exportSnapshot !== null;
  const universeRequired = ktcSyncOk === true;
  const status =
    !sleeperSyncOk && !ktcSyncOk
      ? "FAILED"
      : !sleeperSyncOk ||
          !ktcSyncOk ||
          !footballUsageOk ||
          trustedOptionalFailures > 0 ||
          (universeRequired && !fullKtcUniverseOk) ||
          !draftFresh ||
          !pickOwnershipOk ||
          !projectionsOk ||
          !exportSnapshotOk ||
          errors.length > 0
        ? "PARTIAL_FAILURE"
        : "SUCCESS";

  const summary = {
    leagueHistory,
    rosterChangesCount,
    playersRefreshed,
    mappingWarningsCount: mappingWarnings.length,
    transactionsRecorded,
    ktcPlayersStored,
    ktcFlagged,
    marketObservationsStored,
    consensusPlayersStored,
    marketSourceStatuses,
    footballUsage,
    fullKtcUniverse,
    draftPickMarket,
    tradedPickOwnership,
    projectionRefresh,
    exportSnapshot,
    auditSnapshot: null as { snapshotDate: string; generatedAt: string; changeCount: number } | null,
  };

  // Persist the completed inputs before taking the immutable audit snapshot.
  await prisma.refreshRun.update({ where: { id: runId }, data: { status, finishedAt: new Date(), sleeperSyncOk, ktcSyncOk, summary: JSON.stringify(summary) } });
  try { await retryDatabasePressure(recordDataHealth); }
  catch (error) { errors.push({ source: "integrity_check", message: error instanceof Error ? error.message : String(error) }); }
  try { await preserveTradePrices(); }
  catch (error) { errors.push({ source: "trade_price_preservation", message: error instanceof Error ? error.message : String(error) }); }
  if (status === "SUCCESS" && errors.length === 0) {
    try { auditSnapshot = await recordAuditSnapshot(runId); }
    catch (error) { errors.push({ source: "audit_snapshot", message: error instanceof Error ? error.message : String(error) }); }
  }

  summary.auditSnapshot = auditSnapshot ? { snapshotDate: auditSnapshot.snapshotDate, generatedAt: auditSnapshot.generatedAt, changeCount: auditSnapshot.changes.length } : null;

  await prisma.refreshRun.update({
    where: { id: runId },
    data: {
      status: status === "SUCCESS" && (!auditSnapshot || errors.length > 0) ? "PARTIAL_FAILURE" : status,
      finishedAt: new Date(),
      sleeperSyncOk,
      ktcSyncOk,
      rosterChangesCount,
      playersRefreshed,
      mappingWarnings: JSON.stringify(mappingWarnings),
      errors: JSON.stringify(errors),
      summary: JSON.stringify(summary),
    },
  });
}
