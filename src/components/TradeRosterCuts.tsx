"use client";

import { useState } from "react";
import { formatPoints, formatSigned } from "@/lib/format";
import { rosterCutPlan, selectedCutCost, type RosterTradeAsset, type TradeRosterContext } from "@/lib/tradeRosterCuts";

let request: { at: number; pending: Promise<TradeRosterContext> } | undefined;
function readRosters() {
  if (request && Date.now() - request.at < 45_000) return request.pending;
  const pending = fetch("/api/trade-rosters").then(response => {
    if (!response.ok) throw new Error("Roster data unavailable");
    return response.json() as Promise<TradeRosterContext>;
  }).catch(error => {
    if (request?.pending === pending) request = undefined;
    throw error;
  });
  request = { at: Date.now(), pending };
  return pending;
}

type Side = { id: string; name: string; sends: RosterTradeAsset[]; receives: RosterTradeAsset[] };

function CutPlanner({ context, team, partner, adjustedEdge }: {
  context: TradeRosterContext; team: Side; partner: Side; adjustedEdge: number;
}) {
  const teamRoster = context.rosters[team.id], partnerRoster = context.rosters[partner.id];
  if (!teamRoster || !partnerRoster) return <p role="status">Current roster assignments could not be verified for both teams.</p>;
  const outgoingStillOwned = (side: Side, owned: string[]) => side.sends.every(asset => asset.assetType === "pick" || owned.includes(asset.id));
  if (!outgoingStillOwned(team, teamRoster.ownedIds) || !outgoingStillOwned(partner, partnerRoster.ownedIds)) {
    return <p role="status">Sleeper ownership has changed for a player in this offer. Recheck the trade with the current roster.</p>;
  }
  return <VerifiedPlans teamPlan={rosterCutPlan(teamRoster, team.sends, team.receives, context.limit)}
    partnerPlan={rosterCutPlan(partnerRoster, partner.sends, partner.receives, context.limit)}
    teamName={team.name} partnerName={partner.name} limit={context.limit} adjustedEdge={adjustedEdge} />;
}

type Plan = ReturnType<typeof rosterCutPlan>;
function VerifiedPlans({ teamPlan, partnerPlan, teamName, partnerName, limit, adjustedEdge }: {
  teamPlan: Plan; partnerPlan: Plan; teamName: string; partnerName: string; limit: number; adjustedEdge: number;
}) {
  const [teamCuts, setTeamCuts] = useState(teamPlan.suggested);
  const [partnerCuts, setPartnerCuts] = useState(partnerPlan.suggested);
  const teamCost = selectedCutCost(teamPlan, teamCuts);
  const partnerCost = selectedCutCost(partnerPlan, partnerCuts);
  function planView(name: string, plan: Plan, choices: string[], setChoices: (ids: string[]) => void) {
    const ordered = [...plan.candidates].sort((a, b) => Number(a.starter) - Number(b.starter) || (a.value ?? Infinity) - (b.value ?? Infinity) || a.name.localeCompare(b.name));
    return <div className="space-y-2 rounded-md border border-neutral-700 p-3">
      <p className="font-semibold">{name}</p>
      <p>{plan.afterTrade}/{limit} active after trade · {plan.required} {plan.required === 1 ? "cut" : "cuts"} needed</p>
      {Array.from({ length: Math.min(plan.required, ordered.length) }, (_, index) => <label className="block" key={index}>
        Cut {index + 1}
        <select value={choices[index] ?? ""} className="mt-1 block min-h-10 w-full rounded border border-neutral-700 bg-neutral-900 px-2"
          onChange={event => setChoices(Array.from({ length: plan.required }, (_, slot) => slot === index ? event.target.value : choices[slot] ?? ""))}>
          <option value="">Choose a player</option>
          {ordered.filter(player => choices[index] === player.id || !choices.includes(player.id)).map(player =>
            <option value={player.id} key={player.id}>{player.name} · {player.position} · {player.value === null ? "unpriced" : formatPoints(player.value) + " KTC"}{player.starter ? " · starter" : ""}</option>)}
        </select>
      </label>)}
      {plan.required > ordered.length && <p>There are too few identified cut candidates to clear the active limit in this scenario.</p>}
    </div>;
  }
  return <>
    <div className="grid gap-2 sm:grid-cols-2">
      {planView(teamName, teamPlan, teamCuts, setTeamCuts)}
      {planView(partnerName, partnerPlan, partnerCuts, setPartnerCuts)}
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2 rounded bg-neutral-900 p-3">
      <dt>Trade package edge for {teamName}</dt><dd>{formatSigned(adjustedEdge)} pts</dd>
      <dt>{teamName} cut cost</dt><dd>{teamCost === null ? "Unpriced" : formatPoints(teamCost) + " KTC"}</dd>
      <dt>{partnerName} cut cost</dt><dd>{partnerCost === null ? "Unpriced" : formatPoints(partnerCost) + " KTC"}</dd>
      <dt className="font-semibold">{teamName} after its cuts</dt><dd className="font-semibold">{teamCost === null ? "Unavailable" : formatSigned(adjustedEdge - teamCost) + " pts"}</dd>
      <dt>{partnerName} after its cuts</dt><dd>{partnerCost === null ? "Unavailable" : formatSigned(-adjustedEdge - partnerCost) + " pts"}</dd>
    </dl>
    <p className="mt-2 text-neutral-400">Suggestions start with the lowest priced nonstarters. The after-cut edge subtracts the full KTC cost of each team’s own cuts. Incoming players use an active spot until moved to IR or taxi.</p>
  </>;
}

export default function TradeRosterCuts({ team, partner, adjustedEdge }: { team: Side; partner: Side; adjustedEdge: number }) {
  const [context, setContext] = useState<TradeRosterContext>();
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  function load() {
    setStatus("loading");
    readRosters().then(data => { setContext(data); setStatus("idle"); }).catch(() => setStatus("error"));
  }
  return <details className="mt-3 rounded-md border border-neutral-700 p-3 text-xs" onToggle={event => {
    if (event.currentTarget.open && !context && status === "idle") load();
  }}>
    <summary className="cursor-pointer font-semibold">Model roster cuts</summary>
    <div className="mt-3">
      {status === "loading" && <p role="status">Checking active rosters and current prices…</p>}
      {status === "error" && <p role="status">Live roster data is unavailable. <button type="button" className="underline" onClick={load}>Retry</button></p>}
      {context && <CutPlanner context={context} team={team} partner={partner} adjustedEdge={adjustedEdge} />}
    </div>
  </details>;
}
