import { getSupplementalKtc, supplementalKtc } from "@/lib/supplementalKtc";
import { getVerifiedKtcRange, verifiedKtcArchive } from "@/lib/verifiedKtc";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { computeMarketDataForPlayer } from "@/lib/metrics";
import { getCurrentSignalResults } from "@/lib/signalsEngine";
import { getFreshCurrentMarketMix } from "@/lib/currentMarket";
import { getPlayerFootballData } from "@/lib/playerFootball";
import { ORLANDO_BASELINE_DATE, SLEEPER_LEAGUE_ID } from "@/lib/config";
import { publicTeamName } from "@/lib/publicIdentity";
import { analyzeOwnershipMarket, ownershipCompletion } from "@/lib/ownershipMarket";
import KtcHistoryChart from "@/components/KtcHistoryChart";
import SignalBadge from "@/components/SignalBadge";
import MetricCard from "@/components/MetricCard";
import SectionHeader from "@/components/SectionHeader";
import { formatDateEastern, formatDateTimeEastern, formatPercent, formatPoints, formatSigned } from "@/lib/format";

export const dynamic = "force-dynamic";
const n=(value:number)=>Math.round(value).toLocaleString("en-US");
function draftLabel(profile:Awaited<ReturnType<typeof getPlayerFootballData>>["profile"]){if(!profile?.draftYear)return null;if(profile.draftRound&&profile.draftPick)return`${profile.draftYear} · Round ${profile.draftRound}, pick ${profile.draftPick}${profile.draftTeam?` · ${profile.draftTeam}`:""}`;return String(profile.draftYear)}

export default async function PlayerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const player = await prisma.player.findUnique({ where: { id } });
  if (!player) notFound();
  const [observations, ownershipIntervals, market, mixMap, signals, football] = await Promise.all([
    prisma.ktcObservation.findMany({ where: { playerId: id, validationStatus: "VALID" }, orderBy: { observedAt: "asc" } }),
    prisma.ownershipInterval.findMany({ where: { playerId: id, manager: { league: { sleeperId: SLEEPER_LEAGUE_ID } } }, include: { manager: true }, orderBy: { validFrom: "desc" } }),
    computeMarketDataForPlayer(id),
    getFreshCurrentMarketMix([id]),
    getCurrentSignalResults([id]),
    getPlayerFootballData(id),
  ]);
  const sourceIds = ownershipIntervals.flatMap(row => row.sourceTransactionId ? [row.sourceTransactionId] : []);
  const endDates = ownershipIntervals.flatMap(row => row.validTo ? [row.validTo] : []);
  const transactions = sourceIds.length || endDates.length ? await prisma.transaction.findMany({
    where: { league: { sleeperId: SLEEPER_LEAGUE_ID }, status: "complete",
      OR: [{ sleeperTransactionId: { in: sourceIds } }, { sleeperCreatedAt: { in: endDates } }] },
    select: { sleeperTransactionId: true, sleeperCreatedAt: true, rawPayload: true },
  }) : [];
  const byId = new Map(transactions.map(tx => [tx.sleeperTransactionId, tx]));
  const asOf = new Date();
  const quotes = observations.filter(q => q.value > 0 && q.observedAt <= asOf);
  const ownership = ownershipIntervals.map(row => {
    const rosterId = row.manager.sleeperRosterId;
    const start = ownershipCompletion(byId.get(row.sourceTransactionId ?? "")?.rawPayload ?? "", player.sleeperId, rosterId, "adds");
    const candidates = row.validTo ? transactions
      .filter(tx => +tx.sleeperCreatedAt === +row.validTo!)
      .flatMap(tx => {
        const stamp = ownershipCompletion(tx.rawPayload, player.sleeperId, rosterId, "drops");
        return stamp ? [stamp] : [];
      }) : [];
    const end = candidates.length === 1 ? candidates[0] : null;
    const confirmed = Boolean(start && (!row.validTo || (end && end > start)));
    return { id: row.id, manager: publicTeamName(row.manager), start, end, open: !row.validTo, confirmed,
      metrics: analyzeOwnershipMarket(quotes, confirmed ? start : null, end) };
  });
  const chartStints = ownership.filter(stint => stint.confirmed && stint.start).map(stint => ({
    id: stint.id, manager: stint.manager, start: stint.start!.toISOString(),
    end: (stint.end ?? asOf).toISOString(), open: stint.open,
    high: stint.metrics.high ? { observedAt: stint.metrics.high.observedAt.toISOString(), value: stint.metrics.high.value } : null,
    low: stint.metrics.low ? { observedAt: stint.metrics.low.observedAt.toISOString(), value: stint.metrics.low.value } : null,
  }));
  const signal = signals.get(id) ?? null;
  const mix = mixMap.get(id)!;
  const current = !market.isStale && market.currentValue !== null;
  const baselineLabel = formatDateEastern(ORLANDO_BASELINE_DATE);
  const sourceRows = [
    { key: "KTC", label: "KTC", value: mix.ktcValue },
    { key: "DYNASTY_DEALER", label: "Dynasty Dealer", value: mix.dynastyDealerValue },
  ];
  const latestSeason=football.seasons[0]??null;
  const careerGames=football.seasons.reduce((sum,row)=>sum+row.games,0);
  const careerHalf=football.seasons.reduce((sum,row)=>sum+row.fantasyHalfPpr,0);
  const draft=draftLabel(football.profile);
  const high = market.recordedHigh?.value, low = market.recordedLow?.value;
  const rangePosition = high !== undefined && low !== undefined && high > low && current
    ? (market.currentValue! - low) / (high - low) * 100 : null;
  const latest = market.currentValue;
  const archiveChart = verifiedKtcArchive.players[player.sleeperId];
  const archiveRange = archiveChart ? getVerifiedKtcRange(archiveChart.rows) : null;
  const recoveredBoards = getSupplementalKtc(player.sleeperId, player.ktcId);
  const recoveredRange = recoveredBoards ? getVerifiedKtcRange(recoveredBoards.rows.map(([date, value]) => [date, value] as const)) : null;
  const quoteLabel = (quote: { observedAt: Date; value: number } | null) =>
    quote ? `${formatPoints(quote.value)} · ${formatDateTimeEastern(quote.observedAt.toISOString())}` : "Unavailable";


  return <div className="min-w-0 space-y-6">
    <div><h1 className="text-xl font-semibold text-neutral-100 sm:text-2xl">{player.fullName}</h1><p className="mt-1 text-sm text-neutral-500">{player.position}{player.nflTeam ? ` · ${player.nflTeam}` : ""}{player.status ? ` · ${player.status}` : ""}</p></div>

    {football.profile?<section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3 sm:p-4"><SectionHeader title="Player profile" description="Verified football metadata; separate from dynasty-market valuation."/><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["College",football.profile.college??"—"],["Draft",draft??"Undrafted / not yet drafted"],["Birth date",football.profile.birthDate??"—"],["NFL regular-season games",careerGames?String(careerGames):"None yet"]].map(([label,value])=><div key={label} className="rounded-md bg-neutral-950 p-2.5"><div className="text-[9px] uppercase tracking-wide text-neutral-600">{label}</div><div className="mt-1 text-xs font-medium leading-4 text-neutral-200">{value}</div></div>)}</div></section>:null}

    {football.seasons.length?<section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3 sm:p-4"><SectionHeader title="NFL fantasy production" description="Regular-season box-score production from nflverse. Fantasy-output grades below describe fantasy scoring only; they are not film, scouting or PFF grades."/><div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><MetricCard label="Latest season" value={latestSeason?String(latestSeason.season):"—"} detail={latestSeason?`${latestSeason.games} games`:""}/><MetricCard label="Latest half-PPR PPG" value={latestSeason?latestSeason.fantasyHalfPprPerGame.toFixed(1):"—"}/><MetricCard label="Career tracked games" value={String(careerGames)}/><MetricCard label="Career half-PPR" value={careerGames?careerHalf.toFixed(1):"—"}/></div><div className="overflow-x-auto rounded-lg border border-neutral-800"><table className="w-full min-w-[760px] text-xs"><thead><tr className="bg-neutral-950 text-[9px] uppercase tracking-wide text-neutral-600"><th className="px-2 py-2 text-left">Season</th><th className="px-2 py-2 text-right">G</th><th className="px-2 py-2 text-right">Half PPR</th><th className="px-2 py-2 text-right">PPG</th><th className="px-2 py-2 text-right">Pass Yds</th><th className="px-2 py-2 text-right">Pass TD</th><th className="px-2 py-2 text-right">Rush Yds</th><th className="px-2 py-2 text-right">Rush TD</th><th className="px-2 py-2 text-right">Targets</th><th className="px-2 py-2 text-right">Rec</th><th className="px-2 py-2 text-right">Rec Yds</th><th className="px-2 py-2 text-right">Rec TD</th></tr></thead><tbody>{football.seasons.map(row=><tr key={row.season} className="border-t border-neutral-800 text-neutral-300"><td className="px-2 py-2 font-medium text-neutral-100">{row.season}</td><td className="px-2 py-2 text-right">{row.games}</td><td className="px-2 py-2 text-right">{row.fantasyHalfPpr.toFixed(1)}</td><td className="px-2 py-2 text-right">{row.fantasyHalfPprPerGame.toFixed(1)}</td><td className="px-2 py-2 text-right">{n(row.passingYards)}</td><td className="px-2 py-2 text-right">{n(row.passingTds)}</td><td className="px-2 py-2 text-right">{n(row.rushingYards)}</td><td className="px-2 py-2 text-right">{n(row.rushingTds)}</td><td className="px-2 py-2 text-right">{n(row.targets)}</td><td className="px-2 py-2 text-right">{n(row.receptions)}</td><td className="px-2 py-2 text-right">{n(row.receivingYards)}</td><td className="px-2 py-2 text-right">{n(row.receivingTds)}</td></tr>)}</tbody></table></div>{football.recentGames.length?<div className="mt-3"><div className="mb-2 text-[9px] font-medium uppercase tracking-wide text-neutral-600">Most recent tracked games</div><div className="grid gap-1.5 sm:grid-cols-2">{football.recentGames.map(game=><div key={`${game.season}:${game.week}`} className="flex items-center justify-between gap-3 rounded-md bg-neutral-950 px-2.5 py-2"><div className="text-[10px] text-neutral-400">{game.season} W{game.week}{game.opponent?` vs ${game.opponent}`:""}</div><div className="text-right"><div className="text-xs font-semibold text-neutral-100">{game.fantasyHalfPpr.toFixed(1)} pts</div><div className="text-[8px] text-neutral-600">fantasy-output {game.grade}</div></div></div>)}</div></div>:null}</section>:football.profile?<div className="rounded-lg border border-neutral-800 bg-neutral-900 p-3 text-[11px] text-neutral-500">No NFL regular-season production rows yet. Profile and dynasty-market data remain available without inventing production history.</div>:null}

    {signal && current ? <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SignalBadge signal={signal.signal} confidence={signal.confidence}/><div className="mt-3 grid gap-2 sm:grid-cols-2">{signal.reasonCodes.slice(0,4).map((reason) => <div key={reason.code} className="rounded-md bg-neutral-950 px-2.5 py-2 text-[10px] leading-4 text-neutral-500"><span className="font-medium text-neutral-300">{reason.label}:</span> {reason.detail}</div>)}</div></section> : null}
    <section><SectionHeader title="Market snapshot" description="History confidence counts distinct price states; repeated unchanged ingestion heartbeats do not inflate it."/><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"><MetricCard label="Current KTC" value={formatPoints(current ? market.currentValue : null)}/><MetricCard label="Trusted market" value={formatPoints(current ? mix.consensusValue : null)} detail={mix.consensusValue!==null?`${mix.consensusSourceCount} sources`:"no valid blend"}/><MetricCard label="Latest price move" value={formatSigned(current ? market.changeSinceLastRefresh?.points : null)}/><MetricCard label="7-day" value={formatSigned(current ? market.change7d?.points : null)} detail={current && market.change7d ? formatPercent(market.change7d.percent) : "no valid window"}/><MetricCard label="30-day" value={formatSigned(current ? market.change30d?.points : null)} detail={current && market.change30d ? formatPercent(market.change30d.percent) : "no valid window"}/><MetricCard label={`Since ${baselineLabel}`} value={formatSigned(current ? market.changeSinceBaseline?.points : null)} detail={current && market.changeSinceBaseline ? formatPercent(market.changeSinceBaseline.percent) : "—"}/></div></section>
    {current ? <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SectionHeader title="Trusted source comparison" description="A fresh secondary can be shown here but excluded from the weighted blend if it diverges beyond the validation guard."/><div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{sourceRows.map((source) => {const used=source.key==="KTC"||mix.consensusSources.includes(source.key);return <div key={source.key} className="rounded-md bg-neutral-950 p-2.5"><div className="flex items-center justify-between"><div className="text-[9px] uppercase tracking-wide text-neutral-600">{source.label}</div>{source.value!==null&&source.key!=="KTC"?<span className={`text-[8px] uppercase ${used?"text-emerald-500":"text-amber-500"}`}>{used?"included":"excluded"}</span>:null}</div><div className="mt-1 text-sm font-semibold tabular-nums text-neutral-200">{formatPoints(source.value)}</div>{source.value!==null&&!used?<div className="mt-1 text-[9px] text-amber-600">Outside the current player-level consensus guard.</div>:null}</div>})}</div></section> : null}
    {market.recordedHigh && market.recordedLow ? (
      <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
        <SectionHeader title="Recorded KTC range" description="Highest and lowest validated values in the dashboard’s history. Dates show the first recorded occurrence." />
        <div className="grid grid-cols-2 gap-2">
          {([["Recorded high", market.recordedHigh], ["Recorded low", market.recordedLow]] as const).map(([label, point]) => (
            <div key={label} className="rounded-md bg-neutral-950 p-3">
              <div className="text-[9px] uppercase text-neutral-600">{label}</div>
              <div className="mt-1 text-lg font-semibold text-neutral-100">{formatPoints(point.value)}</div>
              <div className="text-[10px] text-neutral-600">
                {new Date(point.observedAt).toLocaleDateString("en-US", { timeZone: "America/New_York" })}
              </div>
            </div>
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div><dt>Observed range</dt><dd>{formatPoints(high! - low!)} KTC</dd></div>
          <div><dt>Position in range</dt><dd>{formatPercent(rangePosition)}</dd></div>
          <div><dt>Below recorded high</dt><dd>{formatPercent(current && latest !== null ? (high! - latest) / high! * 100 : null)}</dd></div>
          <div><dt>Above recorded low</dt><dd>{formatPercent(current && latest !== null ? (latest - low!) / low! * 100 : null)}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-neutral-500">
          {quotes.length} validated observations from {formatDateEastern(quotes[0]?.observedAt.toISOString() ?? "")}.
          Coverage begins with the first available dashboard record.
        </p>
      </section>
    ) : null}
    {archiveRange && archiveChart ? <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
      <SectionHeader title="Verified KTC chart archive" description="Published Superflex chart dates. These quotes have day precision." />
      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div><dt>Chart high</dt><dd>{formatPoints(archiveRange.high[1])} · {archiveRange.high[0]}</dd></div>
        <div><dt>Chart low</dt><dd>{formatPoints(archiveRange.low[1])} · {archiveRange.low[0]}</dd></div>
        <div><dt>From chart high</dt><dd>{formatPercent(current && latest !== null ? (latest / archiveRange.high[1] - 1) * 100 : null)}</dd></div>
        <div><dt>From chart low</dt><dd>{formatPercent(current && latest !== null ? (latest / archiveRange.low[1] - 1) * 100 : null)}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-neutral-400">{archiveRange.count.toLocaleString()} observations · <a className="underline" href={archiveChart.url}>Source chart</a> · <a className="underline" href={`/api/audit/league-history?version=${verifiedKtcArchive.version}&table=player-prices&player=${player.sleeperId}`}>Download dated prices</a></p>
    </section> : null}
    {recoveredBoards && recoveredRange ? <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
      <SectionHeader title="Recovered KTC boards" description="Independent archives of past Superflex rankings, shown at board-date precision." />
      <dl className="grid grid-cols-2 gap-3 text-xs">
        <div><dt>Recovered board high</dt><dd>{formatPoints(recoveredRange.high[1])} · {recoveredRange.high[0]}</dd></div>
        <div><dt>Recovered board low</dt><dd>{formatPoints(recoveredRange.low[1])} · {recoveredRange.low[0]}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-neutral-400">{recoveredBoards.rows.length} archived dates · <a className="underline" href={`/api/audit/player-board-history?version=${supplementalKtc.version}&player=${player.sleeperId}`}>Download dates and sources</a></p>
    </section> : null}
    <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SectionHeader title="KTC history" description="Validated observations only; daily-close view removes duplicate ingestion noise."/><KtcHistoryChart ownership={chartStints} career={[market.recordedHigh, market.recordedLow]} points={quotes.map((observation) => ({ value: observation.value, observedAt: observation.observedAt.toISOString(), validationStatus: observation.validationStatus }))}/></section>
    <div className="grid gap-4 lg:grid-cols-2"><section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SectionHeader title="Observation log" description={`${market.observationCount} distinct validated price states in decision history.`}/><div className="max-h-80 overflow-auto"><table className="w-full text-xs"><tbody>{[...observations].reverse().map((observation) => <tr key={observation.id} className="border-t border-neutral-800"><td className="py-1 text-neutral-400">{formatDateTimeEastern(observation.observedAt.toISOString())}</td><td className="py-1 text-right text-neutral-100">{formatPoints(observation.value)}</td></tr>)}</tbody></table></div></section><section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
      <SectionHeader title="Recorded ownership ledger" description="Ownership ranges use confirmed Sleeper completion times. Historical gaps are possible." />
      {ownership.length ? <ul className="space-y-2">{ownership.map(stint => {
        const { metrics } = stint;
        const priorValue = metrics.acquisitionQuote?.value;
        const move = (value: number | undefined) =>
          value !== undefined && priorValue !== undefined ? formatSigned(value - priorValue) : "Unavailable";
        return <li key={stint.id} className="rounded-md bg-neutral-950 p-2.5 text-xs">
          <p className="font-semibold text-neutral-200">{stint.manager} {stint.open ? "· Current owner" : ""}</p>
          <p className="text-neutral-400">{stint.start ? formatDateTimeEastern(stint.start.toISOString()) : "Acquisition time unverified"} · {stint.open ? "Present" : stint.end ? formatDateTimeEastern(stint.end.toISOString()) : "Disposal time unverified"}</p>
          {stint.confirmed ? <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            <div><dt>Last quote before acquisition</dt><dd>{quoteLabel(metrics.acquisitionQuote)}</dd></div>
            <div><dt>{stint.open ? "Last quote while owned" : "Last quote before disposal"}</dt><dd>{quoteLabel(metrics.latestOwned)}</dd></div>
            <div><dt>Ownership high</dt><dd>{quoteLabel(metrics.high)}</dd></div>
            <div><dt>Ownership low</dt><dd>{quoteLabel(metrics.low)}</dd></div>
            <div><dt>Change since acquisition quote</dt><dd>{move(metrics.latestOwned?.value)}</dd></div>
            <div><dt>At high / low vs. acquisition quote</dt><dd>{move(metrics.high?.value)} / {move(metrics.low?.value)}</dd></div>
            <div><dt>Coverage</dt><dd>{metrics.observations} validated observations</dd></div>
          </dl> : <p className="mt-1 text-neutral-500">Ownership range unavailable without verified boundaries.</p>}
        </li>;
      })}</ul> : <p className="text-xs text-neutral-500">No ownership intervals recorded.</p>}
    </section></div>
  </div>;
}
