import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { computeMarketDataForPlayer } from "@/lib/metrics";
import { getCurrentSignalResults } from "@/lib/signalsEngine";
import { getFreshCurrentMarketMix } from "@/lib/currentMarket";
import { getPlayerFootballData } from "@/lib/playerFootball";
import { ORLANDO_BASELINE_DATE, SLEEPER_LEAGUE_ID } from "@/lib/config";
import { publicTeamName } from "@/lib/publicIdentity";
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
      </section>
    ) : null}
    <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SectionHeader title="KTC history" description="Validated observations only; daily-close view removes duplicate ingestion noise."/><KtcHistoryChart points={observations.map((observation) => ({ value: observation.value, observedAt: observation.observedAt.toISOString(), validationStatus: observation.validationStatus }))}/></section>
    <div className="grid gap-4 lg:grid-cols-2"><section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SectionHeader title="Observation log" description={`${market.observationCount} distinct validated price states in decision history.`}/><div className="max-h-80 overflow-auto"><table className="w-full text-xs"><tbody>{[...observations].reverse().map((observation) => <tr key={observation.id} className="border-t border-neutral-800"><td className="py-1 text-neutral-400">{formatDateTimeEastern(observation.observedAt.toISOString())}</td><td className="py-1 text-right text-neutral-100">{formatPoints(observation.value)}</td></tr>)}</tbody></table></div></section><section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><SectionHeader title="Recorded ownership ledger" description="Reconstructed from the 2026 Sleeper transaction ledger where possible; current ownership remains authoritative from live Sleeper."/><ul className="space-y-1.5">{ownershipIntervals.map((interval) => <li key={interval.id} className="rounded-md bg-neutral-950 px-2.5 py-2 text-xs"><div className="flex justify-between gap-2"><span className="truncate text-neutral-300">{publicTeamName(interval.manager)}</span><span className="text-[10px] text-neutral-600">{formatDateEastern(interval.validFrom.toISOString())} – {interval.validTo ? formatDateEastern(interval.validTo.toISOString()) : "present"}</span></div>{interval.sourceTransactionId?<div className="mt-1 text-[9px] text-neutral-700">ownership change linked to Sleeper transaction</div>:null}</li>)}</ul>{!ownershipIntervals.length?<p className="text-xs text-neutral-600">No Dynasty Boys ownership interval recorded.</p>:null}</section></div>
  </div>;
}
