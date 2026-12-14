import { availabilityFlag } from "@/lib/teamOutlook";
import { irEligible, taxiDeadlineLabel } from "@/lib/rosterChecks";
import { getDecisionGradePredictiveModels } from "@/lib/predictiveSafety";
export const metadata = { title: "My Team · Dynasty Boys" };
import Link from "next/link";
import { getPrimaryManager, getCurrentRoster } from "@/lib/queries";
import { computeMarketDataForPlayers } from "@/lib/metrics";
import { computeAllTeamValuations, getLatestSlotMap } from "@/lib/teamMetrics";
import {
  getLatestRefreshRun,
  getLatestSuccessfulSleeperSyncTime,
} from "@/lib/refresh";
import { getCurrentSignalResults } from "@/lib/signalsEngine";
import { getVerifiedCheckpointChange } from "@/lib/verifiedCheckpoint";
import PlayerTable, { type PlayerRow } from "@/components/PlayerTable";
import DataBadge from "@/components/DataBadge";
import MetricCard from "@/components/MetricCard";
import SectionHeader from "@/components/SectionHeader";
import SignalBadge from "@/components/SignalBadge";
import {
  formatDateEastern,
  formatDateTimeEastern,
  formatPoints,
  formatSigned,
  timeAgo,
} from "@/lib/format";
import { ORLANDO_BASELINE_DATE, SLEEPER_LEAGUE_ID } from "@/lib/config";
import { getRosters, getLeague, getPlayerCatalog } from "@/lib/sleeper";
import { getLatestMarketSourceStatuses } from "@/lib/marketSources";
import { getFreshCurrentMarketMix } from "@/lib/currentMarket";
import ManualRefreshButton from "@/components/ManualRefreshButton";
import SinceLastVisit from "@/components/SinceLastVisit";
import { prisma } from "@/lib/prisma";
import { publicTeamName } from "@/lib/publicIdentity";
import { summarizeRecentTrade } from "@/lib/recentTradeSummary";
export const dynamic = "force-dynamic";
const COVERAGE_MIN = 0.75;
function tone(
  value: number | null | undefined,
): "neutral" | "positive" | "negative" {
  return value == null || value === 0
    ? "neutral"
    : value > 0
      ? "positive"
      : "negative";
}
function coveredValue(
  value: number | null | undefined,
  coverage: number | undefined,
  total: number,
) {
  return value != null && total > 0 && (coverage ?? 0) / total >= COVERAGE_MIN
    ? value
    : null;
}
function providerDetail(
  source: string,
  stale: boolean,
  run: Awaited<ReturnType<typeof getLatestRefreshRun>>,
) {
  if (!stale) return "Fresh provider";
  const latest = run?.marketSourceStatuses.find((row) => row.source === source);
  if (latest?.message?.toLowerCase().includes("disabled")) {
    return "Disabled";
  }
  if (latest?.ok === false) {
    return "Refresh failed";
  }
  return "Unavailable";
}
export default async function HomePage() {
  const manager = await getPrimaryManager();
  if (!manager)
    return (
      <div className="rounded-lg border border-amber-800 bg-amber-950/30 p-5 text-sm text-amber-200">
        Orlando Oswalds has not been resolved yet. The next scheduled Sleeper
        sync will retry.
      </div>
    );
  const [
    roster,
    valuations,
    slotMap,
    latestRun,
    lastGoodSleeperSync,
    verifiedCheckpoint,
    sleeperRosters,
    league,
    catalog,
    predictionModels,
    recentTrades,
    recentTradeManagers,
  ] = await Promise.all([
    getCurrentRoster(manager.id),
    computeAllTeamValuations(),
    getLatestSlotMap(),
    getLatestRefreshRun(),
    getLatestSuccessfulSleeperSyncTime(),
    getVerifiedCheckpointChange(manager.id),
    getRosters(SLEEPER_LEAGUE_ID).catch(() => []),
    getLeague(SLEEPER_LEAGUE_ID),
    getPlayerCatalog(),
    getDecisionGradePredictiveModels(),
    prisma.transaction.findMany({ where: { league: { sleeperId: SLEEPER_LEAGUE_ID }, type: "trade" }, orderBy: { sleeperCreatedAt: "desc" }, take: 3, select: { id: true, sleeperCreatedAt: true, rosterIdsInvolved: true, adds: true, draftPicks: true, waiverBudget: true } }),
    prisma.manager.findMany({ where: { league: { sleeperId: SLEEPER_LEAGUE_ID } } }),
  ]);
  const teamNamesByRoster = new Map(recentTradeManagers.map(row => [row.sleeperRosterId, publicTeamName(row)]));
  const playerNamesBySleeper = Object.fromEntries(Object.entries(catalog).map(([id, player]) => [id, player.full_name ?? `Player ${id}`]));
  const recentTradeSummaries = recentTrades.map(tx => ({ ...tx, summary: summarizeRecentTrade(tx, teamNamesByRoster, playerNamesBySleeper) }));
  const playerIds = roster.map((p) => p.id);
  // Require affirmative external ownership even when a trade occurred after the last sync.
  const liveOwn = new Set(sleeperRosters.find(r => r.roster_id === manager.sleeperRosterId)?.players ?? []);
  const externalIds = sleeperRosters.flatMap(r => r.roster_id === manager.sleeperRosterId ? [] : r.players ?? [])
    .filter(id => !liveOwn.has(id));
  const [marketData, marketMix, sourceStatuses, signals, externalPlayers] = await Promise.all([
    computeMarketDataForPlayers(playerIds),
    getFreshCurrentMarketMix(playerIds),
    getLatestMarketSourceStatuses(),
    getCurrentSignalResults(playerIds),
    prisma.player.findMany({ where: { sleeperId: { in: externalIds } }, select: { id: true } }),
  ]);
  const confirmedExternal = new Set(externalPlayers.map(p => p.id));
  const rows: PlayerRow[] = roster.map((player) => {
      const market = marketData.get(player.id)!,
        mix = marketMix.get(player.id)!,
        signal = signals.get(player.id) ?? null;
      return {
        id: player.id,
        fullName: player.fullName,
        position: player.position,
        nflTeam: player.nflTeam,
        status: player.status,
        slot: slotMap.get(`${manager.id}:${player.id}`) ?? "BENCH",
        currentValue: market.currentValue,
        currentObservedAt: market.currentObservedAt,
        consensusValue: mix.consensusValue,
        consensusSourceCount: mix.consensusSourceCount,
        consensusSources: mix.consensusSources,
        tradyrValue: mix.tradyrValue,
        dynastyDealerValue: mix.dynastyDealerValue,
        isStale: market.isStale,
        pendingReview: market.pendingReview,
        changeSinceLastRefresh: market.changeSinceLastRefresh?.points ?? null,
        change7dPoints: market.change7d?.points ?? null,
        change7dPercent: market.change7d?.percent ?? null,
        change30dPoints: market.change30d?.points ?? null,
        change30dPercent: market.change30d?.percent ?? null,
        changeBaselinePoints: market.changeSinceBaseline?.points ?? null,
        changeBaselinePercent: market.changeSinceBaseline?.percent ?? null,
        high: market.high?.value ?? null,
        low: market.low?.value ?? null,
        distFromHighPercent: market.distanceFromHigh?.percent ?? null,
        distFromLowPercent: market.distanceFromLow?.percent ?? null,
        sparkline: market.sparkline,
        signal: market.isStale ? null : (signal?.signal ?? null),
        signalScore: market.isStale ? null : (signal?.score ?? null),
        signalConfidence: market.isStale ? null : (signal?.confidence ?? null),
        signalReason: market.isStale
          ? null
          : (signal?.reasonCodes
              .slice(0, 2)
              .map((r) => r.detail)
              .join(" · ") ?? null),
      };
    }),
    my = valuations.find((v) => v.managerId === manager.id);
  if (!my) return null;
  const anyIncomplete = valuations.some((v) => !v.capitalComplete),
    rank = (
      key:
        | "totalDynastyValue"
        | "playerCapital"
        | "draftCapital"
        | "optimalLineupValue"
        | "depthValue",
    ) =>
      [...valuations]
        .sort((a, b) => b[key] - a[key])
        .findIndex((v) => v.managerId === manager.id) + 1,
    totalPlayers = my.playerCount,
    change7d = coveredValue(my.change7d, my.change7dCoverage, totalPlayers),
    change30d = coveredValue(my.change30d, my.change30dCoverage, totalPlayers),
    baselineChange = coveredValue(
      my.changeSinceBaseline,
      my.changeSinceBaselineCoverage,
      totalPlayers,
    ),
    checkpointChange = sourceStatuses.KTC?.stale
      ? null
      : verifiedCheckpoint.change,
    latestSleeperFailed =
      !!latestRun &&
      latestRun.status !== "RUNNING" &&
      latestRun.sleeperSyncOk === false,
    draftUnavailable = !my.draftMarketAvailable,
    draftStale = my.draftMarketStale || my.draftOwnershipStale,
    actionable = rows
      .filter(
        (r) =>
          ["SELL_HIGH", "CUT_BAIT"].includes(r.signal ?? "") &&
          r.signalConfidence !== "LOW",
      )
      .sort((a, b) => (b.signalScore ?? 0) - (a.signalScore ?? 0))
      .slice(0, 4),
    spreads = rows
      .filter(
        (r) =>
          !r.isStale && r.consensusValue !== null && r.currentValue !== null,
      )
      .map((r) => ({
        ...r,
        spreadPct:
          ((r.consensusValue! - r.currentValue!) / r.currentValue!) * 100,
        spreadPoints: r.consensusValue! - r.currentValue!,
      }))
      .filter(
        (r) => Math.abs(r.spreadPct) >= 3 && Math.abs(r.spreadPoints) >= 100,
      )
      .sort((a, b) => Math.abs(b.spreadPct) - Math.abs(a.spreadPct))
      .slice(0, 4),
    baselineLabel = formatDateEastern(ORLANDO_BASELINE_DATE),
    consensusCovered = roster.filter(
      (p) => marketMix.get(p.id)?.consensusValue !== null,
    ).length,
    provisional = "#",
    lineupProblems = rows.filter((row) => row.slot === "STARTER" && availabilityFlag(catalog[roster.find(player => player.id === row.id)!.sleeperId]?.injury_status || row.status)),
    illegalIr = rows.filter((row) => row.slot === "IR" && irEligible(catalog[roster.find(player => player.id === row.id)!.sleeperId]?.injury_status || row.status, league.settings) === false),
    taxi = taxiDeadlineLabel(Number(league.settings.taxi_deadline), league.status === "in_season"),
    topSell = rows.filter((row) => row.signal === "SELL_HIGH" && row.signalConfidence !== "LOW").sort((a, b) => (b.signalScore ?? 0) - (a.signalScore ?? 0))[0],
    topBuy = [...predictionModels.values()].filter(row => !playerIds.includes(row.playerId) && confirmedExternal.has(row.playerId) && row.confidence === "HIGH" && row.modelEdgePercent > 0).sort((a, b) => b.modelEdgePercent - a.modelEdgePercent)[0],
    faabUsed = sleeperRosters.find((roster) => roster.roster_id === manager.sleeperRosterId)?.settings?.waiver_budget_used,
    faabRemaining = Number.isFinite(faabUsed) ? Math.max(0, Number(league.settings.waiver_budget ?? 100) - Number(faabUsed)) : null,
    capitalAsOf = rows.map((row) => row.currentObservedAt).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <section>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-100 sm:text-2xl">
              Orlando Oswalds
            </h1>
            <p className="mt-1 text-[11px] text-neutral-500 sm:text-xs">
              {roster.length} current roster entries · last confirmed Sleeper
              sync {timeAgo(lastGoodSleeperSync)}
            </p>
          </div>
          <div className="mt-2 flex w-fit items-start gap-2 sm:mt-0"><ManualRefreshButton /><Link href="/trade-finder" className="inline-flex rounded-md border border-emerald-800 bg-emerald-950/30 px-3 py-1.5 text-xs font-medium text-emerald-300">Open Trade Lab →</Link></div>
        </div>
      </section>
      <div className="home-priorities">
        <section className="home-visit-card"><span className="trade-eyebrow">Needs attention</span><h2>{lineupProblems.length + illegalIr.length ? `${lineupProblems.length + illegalIr.length} roster check${lineupProblems.length + illegalIr.length === 1 ? "" : "s"}` : 'No flagged lineup issues'}</h2><p>{[...lineupProblems.map(row => row.fullName + ': check starter status'), ...illegalIr.map(row => row.fullName + ': review IR eligibility')].join(' · ') || 'Review weekly projections before kickoff; injury and role information can change.'}</p><Link href="/projections">Check weekly lineup →</Link></section>
      <SinceLastVisit current={{ playerCapital: my.playerCapital, rosterCount: roster.length, lineupIssues: lineupProblems.length, observedAt: capitalAsOf }} />
        <section className="home-visit-card"><span className="trade-eyebrow">Best next research step</span><h2>{topBuy ? `Review ${topBuy.fullName}` : topSell ? `Review ${topSell.fullName}` : 'Compare trade targets'}</h2><p>{topBuy ? 'A high-confidence model disagreement worth checking against price, role, and team fit.' : topSell ? 'A qualified sell-high signal on your roster. Compare a real return before acting.' : 'No qualified directional signal. Explore roster-fit offers without forcing a trade.'}</p><Link href={topBuy ? '/players/' + topBuy.playerId : topSell ? '/players/' + topSell.id : '/trade-finder'}>Open supporting evidence →</Link></section>
      </div>
      <section className="rounded-lg border border-emerald-900/60 bg-emerald-950/10 p-3 sm:p-4">
        <SectionHeader title="This week" description="Current lineup actions, roster legality, market decisions and waiver budget in one place." />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded bg-neutral-950 p-3"><div className="text-xs text-neutral-400">Lineup issues</div><div className={`mt-1 text-lg font-semibold ${lineupProblems.length ? "text-red-300" : "text-emerald-300"}`}>{lineupProblems.length}</div><div className="text-xs text-neutral-400">{lineupProblems.map((row) => row.fullName).join(", ") || "No injured starters"}</div></div>
          <div className="rounded bg-neutral-950 p-3"><div className="text-xs text-neutral-400">Illegal IR</div><div className={`mt-1 text-lg font-semibold ${illegalIr.length ? "text-red-300" : "text-emerald-300"}`}>{illegalIr.length}</div><div className="text-xs text-neutral-400">{illegalIr.map((row) => row.fullName).join(", ") || "IR slots valid"}</div></div>
          <div className="rounded bg-neutral-950 p-3"><div className="text-xs text-neutral-400">Taxi check</div><div className="mt-1 font-semibold text-neutral-100">{taxi.locked ? "Additions locked" : taxi.label}</div><div className="text-xs text-neutral-400">{taxi.locked ? `${taxi.label}; promotions out are allowed` : "Promotions out are always allowed"}</div></div>
          <div className="rounded bg-neutral-950 p-3"><div className="text-xs text-neutral-400">Decision signals</div><div className="mt-1 text-sm text-neutral-100">Roster sell-high: {topSell?.fullName ?? "No qualified signal"}</div><div className="text-sm text-neutral-100">External buy target: {topBuy?.fullName ?? "None meets the model evidence gates"}</div></div>
          <div className="rounded bg-neutral-950 p-3"><div className="text-xs text-neutral-400">FAAB left</div><div className="mt-1 text-lg font-semibold text-emerald-300">{faabRemaining === null ? "—" : `$${faabRemaining}`}</div><Link href="/waivers" className="text-xs text-emerald-400">Open waivers →</Link></div>
        </div>
      </section>
      {latestSleeperFailed ? (
        <div className="rounded-lg border border-red-900/80 bg-red-950/25 p-3 text-xs leading-5 text-red-200">
          The latest Sleeper sync failed. Showing the last confirmed roster from{" "}
          {timeAgo(lastGoodSleeperSync)}.
        </div>
      ) : null}
      {anyIncomplete ? (
        <div className="rounded-lg border border-amber-900/70 bg-amber-950/20 p-3 text-[11px] leading-5 text-amber-200">
          League capital ranks are <strong>provisional</strong>:{" "}
          {valuations.reduce((s, v) => s + v.missingValueCount, 0)} rostered
          player values are unknown on other rosters. Orlando Oswalds is{" "}
          {my.lastKnownPlayerCount}/{my.playerCount} covered; unknown opposing
          assets are not treated as zero.
        </div>
      ) : null}
      {draftStale && !draftUnavailable ? (
        <div className="rounded-lg border border-amber-900/70 bg-amber-950/20 p-3 text-[11px] text-amber-200">
          Draft portfolio is last-known because the pick board or pick ownership
          is stale. Current Trade Lab pick recommendations are withheld until
          both are fresh.
        </div>
      ) : null}
      <section className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-neutral-200">
              Current data health
            </div>
            <div className="text-[10px] text-neutral-600">
              Fresh provider status and Orlando Oswalds coverage are separate checks.
            </div>
          </div>
          <Link href="/settings" className="text-[10px] text-neutral-500">
            Details
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <DataBadge
            label="Sleeper"
            state={
              latestSleeperFailed
                ? "bad"
                : lastGoodSleeperSync
                  ? "good"
                  : "warn"
            }
            detail={
              latestSleeperFailed
                ? "Last sync failed"
                : lastGoodSleeperSync
                  ? "Available"
                  : "Unavailable"
            }
          />
          <DataBadge
            label="KTC"
            state={sourceStatuses.KTC.stale ? "warn" : "good"}
            detail={`${my.lastKnownPlayerCount}/${my.playerCount} Orlando Oswalds`}
          />
          <DataBadge
            label="Dynasty Dealer"
            state={sourceStatuses.DYNASTY_DEALER.stale ? "warn" : "good"}
            detail={providerDetail(
              "DYNASTY_DEALER",
              sourceStatuses.DYNASTY_DEALER.stale,
              latestRun,
            )}
          />
        </div>
      </section>
      <section id="capital">
        <p className="mb-2 text-xs text-neutral-400">Player values as of {formatDateTimeEastern(capitalAsOf)} · Pick values as of {formatDateTimeEastern(my.draftMarketObservedAt)}</p>
        <SectionHeader
          title="Dynasty snapshot"
          description={`Player value plus pick value measures trade capital. Lineup value measures the starters, while depth is the remaining roster. Prices as of ${formatDateTimeEastern(capitalAsOf)}.`}
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <MetricCard
            label={
              draftUnavailable
                ? "Known player capital"
                : "Known dynasty capital"
            }
            value={formatPoints(
              draftUnavailable ? my.playerCapital : my.totalDynastyValue,
            )}
            tone={anyIncomplete || draftStale ? "warning" : "neutral"}
            detail={`${provisional}${rank(draftUnavailable ? "playerCapital" : "totalDynastyValue")}/${valuations.length}${anyIncomplete ? " provisional" : ""}`}
          />
          <MetricCard
            label="Player capital"
            value={formatPoints(my.playerCapital)}
            detail={`${provisional}${rank("playerCapital")} · ${my.lastKnownPlayerCount}/${my.playerCount} known`}
          />
          <MetricCard
            label="Draft capital"
            value={draftUnavailable ? "—" : formatPoints(my.draftCapital)}
            tone={draftStale ? "warning" : "neutral"}
            detail={
              draftUnavailable
                ? "unavailable"
                : `#${rank("draftCapital")} · ${my.draftPickCount} picks`
            }
          />
          <MetricCard
            label="Start-eligible lineup"
            value={formatPoints(my.optimalLineupValue)}
            detail={`${provisional}${rank("optimalLineupValue")} · IR/taxi excluded`}
          />
          <MetricCard
            label="7-day"
            value={change7d === null ? "—" : formatSigned(change7d)}
            tone={tone(change7d)}
            detail={`${my.change7dCoverage}/${totalPlayers} comparable`}
          />
          <MetricCard
            label="30-day"
            value={change30d === null ? "—" : formatSigned(change30d)}
            tone={tone(change30d)}
            detail={`${my.change30dCoverage}/${totalPlayers} comparable`}
          />
          <MetricCard
            label={`Since ${formatDateEastern(verifiedCheckpoint.observedAt)} verified`}
            value={
              checkpointChange === null ? "—" : formatSigned(checkpointChange)
            }
            tone={tone(checkpointChange)}
            detail={`${verifiedCheckpoint.comparablePlayers}/${verifiedCheckpoint.rosterPlayers} comparable`}
          />
          <MetricCard
            label={`Since ${baselineLabel}`}
            value={baselineChange === null ? "—" : formatSigned(baselineChange)}
            tone={tone(baselineChange)}
            detail={`${my.changeSinceBaselineCoverage}/${totalPlayers} comparable`}
          />
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
          <SectionHeader
            title="Players to shop, hold or target"
            href="/players"
            hrefLabel="All players"
          />
          <div className="space-y-2">
            {actionable.length ? (
              actionable.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-3"
                >
                  <Link href={`/players/${row.id}`} className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-neutral-100">
                      {row.fullName}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] text-neutral-500">
                      {row.signalReason}
                    </div>
                  </Link>
                  {row.signal ? (
                    <SignalBadge
                      signal={row.signal}
                      confidence={row.signalConfidence}
                    />
                  ) : null}
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-xs text-neutral-500">
                No decision-grade directional action right now.
              </div>
            )}
          </div>
        </section>
        <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
          <SectionHeader
            title="Where dynasty markets disagree"
            description="Fresh KTC vs fresh trusted secondary blend; this is disagreement, not proof that either side is correct."
          />
          <div className="space-y-2">
            {spreads.length ? (
              spreads.map((row) => (
                <Link
                  key={row.id}
                  href={`/players/${row.id}`}
                  className="grid grid-cols-[1fr_auto] gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-3"
                >
                  <div>
                    <div className="truncate text-sm font-medium text-neutral-100">
                      {row.fullName}
                    </div>
                    <div className="text-[10px] text-neutral-600">
                      KTC {formatPoints(row.currentValue)} · trusted{" "}
                      {formatPoints(row.consensusValue)} ·{" "}
                      {formatSigned(row.spreadPoints)}
                    </div>
                  </div>
                  <div
                    className={
                      row.spreadPct >= 0 ? "text-emerald-300" : "text-red-300"
                    }
                  >
                    {row.spreadPct >= 0 ? "+" : ""}
                    {row.spreadPct.toFixed(1)}%
                  </div>
                </Link>
              ))
            ) : (
              <div className="text-xs text-neutral-600">
                No material fresh disagreement.
              </div>
            )}
          </div>
        </section>
      </div>
      {consensusCovered < roster.length ? (
        <div className="text-[10px] text-neutral-700">
          Trusted-market coverage: {consensusCovered}/{roster.length} Orlando Oswalds
          players.
        </div>
      ) : null}

      <section className="home-trades-card"><div className="home-visit-head"><div><span className="trade-eyebrow">League activity</span><h2>Recent trades</h2></div><Link href="/trade-review">All recorded trades →</Link></div>{recentTradeSummaries.length ? <div className="home-trades-list">{recentTradeSummaries.map(tx => <Link href={"/trade-review?trade=" + encodeURIComponent(tx.id)} key={tx.id}><strong>{tx.summary.title}</strong><small>{formatDateTimeEastern(tx.sleeperCreatedAt.toISOString())}</small><span className="home-trade-packages">{tx.summary.packages.map((side, index) => <span key={index}><b>{side.team} gets</b> {side.assets.join(" + ") || "Package details unavailable"}</span>)}</span><span className="home-trade-link">Full review →</span></Link>)}</div> : <p>No trades have been synced yet.</p>}</section>
      <section>
        <SectionHeader
          title="Orlando Oswalds roster"
          description="Current Sleeper ownership with fresh decision metrics only."
        />
        <PlayerTable rows={rows} />
      </section>
    </div>
  );
}
