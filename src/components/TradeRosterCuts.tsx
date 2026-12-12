"use client";

import { useState } from "react";
import { formatDateTimeEastern, formatPoints, formatSigned } from "@/lib/format";
import { rosterCutPlan, selectedCutCost, tradeEdgeVersusKeepingRoster, type RosterTradeAsset, type TradeRosterContext } from "@/lib/tradeRosterCuts";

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
    teamKeep={rosterCutPlan(teamRoster, [], [], context.limit)}
    partnerKeep={rosterCutPlan(partnerRoster, [], [], context.limit)}
    teamName={team.name} partnerName={partner.name} limit={context.limit} adjustedEdge={adjustedEdge} checkedAt={context.checkedAt} />;
}

type Plan = ReturnType<typeof rosterCutPlan>;
function CutChoices({ title, scenario, plan, limit, choices, onChange }: {
  title: string;
  scenario: "With trade" | "Keep roster";
  plan: Plan;
  limit: number;
  choices: string[];
  onChange: (ids: string[]) => void;
}) {
  const ordered = [...plan.candidates].sort((a, b) => Number(a.starter) - Number(b.starter) || (a.value ?? Infinity) - (b.value ?? Infinity) || a.name.localeCompare(b.name));
  return <fieldset className="space-y-2 rounded-md border border-neutral-700 p-3">
    <legend className="px-1 font-semibold">{title} · {scenario}</legend>
    <p>{plan.afterTrade}/{limit} active · {plan.required} {plan.required === 1 ? "cut" : "cuts"} needed</p>
    {Array.from({ length: Math.min(plan.required, ordered.length) }, (_, index) => <label className="block" key={index}>
      Cut {index + 1}
      <select value={choices[index] ?? ""} className="mt-1 block min-h-10 w-full rounded border border-neutral-700 bg-neutral-900 px-2"
        onChange={event => onChange(Array.from({ length: plan.required }, (_, slot) => slot === index ? event.target.value : choices[slot] ?? ""))}>
        <option value="">Choose a player</option>
        {ordered.filter(player => choices[index] === player.id || !choices.includes(player.id)).map(player =>
          <option value={player.id} key={player.id}>{player.name} · {player.position} · {player.value === null ? "unpriced" : formatPoints(player.value) + " KTC"}{player.starter ? " · starter" : ""}</option>)}
      </select>
    </label>)}
    {plan.required > ordered.length && <p>Sleeper roster data identified too few cut candidates for this scenario.</p>}
  </fieldset>;
}

const signedPoints = (value: number | null) => value === null ? "Unavailable" : formatSigned(value) + " pts";
const cutPoints = (value: number | null) => value === null ? "Select priced cuts" : formatPoints(value) + " KTC";

function TeamCutComparison({ name, withTrade, keepRoster, limit, packageEdge }: {
  name: string;
  withTrade: Plan;
  keepRoster: Plan;
  limit: number;
  packageEdge: number;
}) {
  const [tradeCuts, setTradeCuts] = useState(withTrade.suggested);
  const [keepCuts, setKeepCuts] = useState(keepRoster.suggested);
  const tradeCost = selectedCutCost(withTrade, tradeCuts);
  const keepCost = selectedCutCost(keepRoster, keepCuts);
  const versusKeep = tradeEdgeVersusKeepingRoster(packageEdge, tradeCost, keepCost);

  return <section className="space-y-2">
    <div className="grid gap-2 sm:grid-cols-2">
      <CutChoices title={name} scenario="With trade" plan={withTrade} limit={limit} choices={tradeCuts} onChange={setTradeCuts} />
      {keepRoster.required > 0 && <CutChoices title={name} scenario="Keep roster" plan={keepRoster} limit={limit} choices={keepCuts} onChange={setKeepCuts} />}
    </div>
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded bg-neutral-900 p-3" aria-live="polite">
      <dt>Trade package edge</dt><dd>{signedPoints(packageEdge)}</dd>
      <dt>Cut cost with trade</dt><dd>{cutPoints(tradeCost)}</dd>
      <dt>Cut cost to keep roster</dt><dd>{cutPoints(keepCost)}</dd>
      <dt className="font-semibold">{name} trade edge vs. keeping roster</dt><dd className="font-semibold">{signedPoints(versusKeep)}</dd>
    </dl>
  </section>;
}

function VerifiedPlans({ teamPlan, partnerPlan, teamKeep, partnerKeep, teamName, partnerName, limit, adjustedEdge, checkedAt }: {
  teamPlan: Plan; partnerPlan: Plan; teamKeep: Plan; partnerKeep: Plan;
  teamName: string; partnerName: string; limit: number; adjustedEdge: number; checkedAt: string;
}) {
  return <div className="space-y-4">
    <TeamCutComparison name={teamName} withTrade={teamPlan} keepRoster={teamKeep} limit={limit} packageEdge={adjustedEdge} />
    <TeamCutComparison name={partnerName} withTrade={partnerPlan} keepRoster={partnerKeep} limit={limit} packageEdge={-adjustedEdge} />
    <p className="text-neutral-400">Roster checked {formatDateTimeEastern(checkedAt)}. The comparison subtracts cut costs with the trade and credits the cuts you would otherwise make. Suggestions start with the lowest priced nonstarters. Incoming players use an active spot until moved to IR or taxi.</p>
  </div>;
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
