"use client";

import { formatSeasonOdds } from "@/lib/format";
import { useState } from "react";
import { projectOptimalWeeklyPoints } from "@/lib/lineupProjection";
import {
  runLeagueSimulation,
  type SimulationContext,
} from "@/lib/simulationCore";
import type { PredictiveTradeAsset } from "@/lib/tradeImpact";

export type { PredictiveTradeAsset } from "@/lib/tradeImpact";

interface Props {
  assets: PredictiveTradeAsset[];
  context: SimulationContext;
  primaryManagerId: string;
  primaryManagerName: string;
  baselinePlayoff: number;
  baselineTitle: number;
  lineupWeight: number;
  iterations: number;
  oddsAvailable: boolean;
  seasonStatus: string;
}

const points = (value: number) => Math.round(value).toLocaleString("en-US");
const signed = (value: number, digits = 0) =>
  `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;

function Side({
  title,
  assets,
  selected,
  setSelected,
}: {
  title: string;
  assets: PredictiveTradeAsset[];
  selected: string[];
  setSelected: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const chosen = selected
    .map((id) => assets.find((asset) => asset.id === id))
    .filter(Boolean) as PredictiveTradeAsset[];
  const available = assets
    .filter(
      (asset) =>
        !selected.includes(asset.id) &&
        `${asset.name} ${asset.position}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    );

  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
        {title}
      </div>
      <input
        aria-label={`Search assets for ${title}`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search player or pick…"
        className="mt-2 min-h-11 w-full rounded-md border border-neutral-800 bg-neutral-900 px-2.5 text-xs text-neutral-200 outline-none focus:border-emerald-800"
      />
      <div className="mt-2 max-h-40 space-y-1 overflow-auto">
        {!available.length ? <p className="p-2 text-xs text-neutral-400">No unselected assets match this search.</p> : null}
        {available.map((asset) => (
          <button
            key={asset.id}
            onClick={() => {
              setSelected([...selected, asset.id]);
              setQuery("");
            }}
            className="flex min-h-11 w-full items-center justify-between rounded-md bg-neutral-900 px-2.5 py-2 text-left"
          >
            <span className="break-words text-xs text-neutral-200">
              {asset.position} · {asset.name}
            </span>
            <span className="shrink-0 text-xs text-neutral-400">
              {points(asset.marketValue)}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-3 space-y-1">
        {chosen.map((asset) => (
          <div
            key={asset.id}
            className="flex items-center justify-between rounded-md border border-neutral-800 bg-neutral-900 px-2.5 py-2"
          >
            <div>
              <div className="text-xs text-neutral-100">{asset.name}</div>
              <div className="text-xs text-neutral-600">
                {asset.position} · model {points(asset.modelValue)}
              </div>
            </div>
            <button
              onClick={() =>
                setSelected(selected.filter((id) => id !== asset.id))
              }
              aria-label={`Remove ${asset.name}`}
              className="min-h-11 shrink-0 px-2 text-xs text-neutral-400"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function lineupPpg(assets: PredictiveTradeAsset[]) {
  return projectOptimalWeeklyPoints(
    assets
      .filter((asset) => asset.assetType === "player")
      .map((asset) => ({
        id: asset.id,
        position: asset.position,
        projectedPpg: asset.projectedPpg,
        slot: asset.slot,
      })),
  );
}

export default function PredictiveTradeImpact({
  assets,
  context,
  primaryManagerId,
  primaryManagerName,
  baselinePlayoff,
  baselineTitle,
  lineupWeight, iterations, oddsAvailable, seasonStatus,
}: Props) {
  const managers = [
    ...new Map(
      assets
        .filter((asset) => asset.managerId !== primaryManagerId)
        .map((asset) => [asset.managerId, asset.managerName]),
    ).entries(),
  ];
  const [other, setOther] = useState(managers[0]?.[0] ?? "");
  const [giveIds, setGiveIds] = useState<string[]>([]);
  const [getIds, setGetIds] = useState<string[]>([]);

  const primaryAssets = assets.filter(
    (asset) => asset.managerId === primaryManagerId,
  );
  const otherAssets = assets.filter((asset) => asset.managerId === other);
  const give = giveIds
    .map((id) => primaryAssets.find((asset) => asset.id === id))
    .filter(Boolean) as PredictiveTradeAsset[];
  const get = getIds
    .map((id) => otherAssets.find((asset) => asset.id === id))
    .filter(Boolean) as PredictiveTradeAsset[];

  const beforePlayers = primaryAssets.filter(
    (asset) => asset.assetType === "player",
  );
  const afterPlayers = [
    ...beforePlayers.filter((asset) => !giveIds.includes(asset.id)),
    ...get
      .filter((asset) => asset.assetType === "player")
      .map((asset) => ({
        ...asset,
        managerId: primaryManagerId,
        slot: "BENCH",
      })),
  ];
  const otherBeforePlayers = otherAssets.filter(
    (asset) => asset.assetType === "player",
  );
  const otherAfterPlayers = [
    ...otherBeforePlayers.filter((asset) => !getIds.includes(asset.id)),
    ...give
      .filter((asset) => asset.assetType === "player")
      .map((asset) => ({ ...asset, managerId: other, slot: "BENCH" })),
  ];

  const beforePpg = lineupPpg(beforePlayers);
  const afterPpg = lineupPpg(afterPlayers);
  const otherBeforePpg = lineupPpg(otherBeforePlayers);
  const otherAfterPpg = lineupPpg(otherAfterPlayers);
  const marketDelta =
    get.reduce((sum, asset) => sum + asset.marketValue, 0) -
    give.reduce((sum, asset) => sum + asset.marketValue, 0);
  const modelDelta =
    get.reduce((sum, asset) => sum + asset.modelValue, 0) -
    give.reduce((sum, asset) => sum + asset.modelValue, 0);
  const forecastDelta =
    get.reduce((sum, asset) => sum + asset.forecast1y, 0) -
    give.reduce((sum, asset) => sum + asset.forecast1y, 0);

  const delta = beforePpg != null && afterPpg != null ? afterPpg - beforePpg : null;
  const partnerDelta = otherBeforePpg != null && otherAfterPpg != null ? otherAfterPpg - otherBeforePpg : null;
  const scenario = (() => {
    if (!give.length || !get.length || !other || !oddsAvailable || delta == null || partnerDelta == null) return null;
    const adjusted = (id: string, change: number) => {
      const mean = context.teams.find(t => t.id === id)!.mean + change * lineupWeight;
      return { mean, sd: Math.max(12, mean * .2) };
    };
    return runLeagueSimulation(context, iterations, {
      [primaryManagerId]: adjusted(primaryManagerId, delta),
      [other]: adjusted(other, partnerDelta),
    }).find(result => result.teamId === primaryManagerId);
  })();

  const otherName = managers.find(([id]) => id === other)?.[1] ?? "Other team";


  return (
    <div className="space-y-3">
      <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
        <h2 className="text-sm font-semibold text-neutral-100">
          Trade Impact Simulator
        </h2>
        <p className="mt-1 text-xs leading-4 text-neutral-500">
          This answers a different question than value balance: what does the
          trade do to Orlando Oswalds&apos; modeled lineup, fair-value portfolio and
          simulated title path?
        </p>
        <label className="mt-3 block max-w-sm text-xs uppercase tracking-wide text-neutral-600">
          Trade partner
          <select
            value={other}
            onChange={(event) => {
              setOther(event.target.value);
              setGetIds([]);
            }}
            className="mt-1 min-h-11 w-full rounded-md border border-neutral-800 bg-neutral-950 px-2 text-xs text-neutral-200"
          >
            {managers.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <Side
          title={`${primaryManagerName} gives`}
          assets={primaryAssets}
          selected={giveIds}
          setSelected={setGiveIds}
        />
        <Side
          title={`${otherName} gives`}
          assets={otherAssets}
          selected={getIds}
          setSelected={setGetIds}
        />
      </div>

      {give.length && get.length ? (
        <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-md bg-neutral-950 p-2.5">
              <div className="text-xs uppercase text-neutral-600">
                Optimal lineup
              </div>
              <div
                className={`mt-1 text-base font-semibold ${delta == null ? "text-neutral-400" : delta >= 0 ? "text-emerald-300" : "text-red-300"}`}
              >
                {delta == null ? "Incomplete" : `${signed(delta, 1)} pts`}
              </div>
              <div className="text-xs text-neutral-600">
                {beforePpg?.toFixed(1) ?? "—"} → {afterPpg?.toFixed(1) ?? "—"}
              </div>
            </div>
            <div className="rounded-md bg-neutral-950 p-2.5">
              <div className="text-xs uppercase text-neutral-600">
                Model value
              </div>
              <div
                className={`mt-1 text-base font-semibold ${modelDelta >= 0 ? "text-emerald-300" : "text-red-300"}`}
              >
                {modelDelta >= 0 ? "+" : ""}
                {points(modelDelta)}
              </div>
              <div className="text-xs text-neutral-600">
                evidence-gated fair value
              </div>
            </div>
            <div className="rounded-md bg-neutral-950 p-2.5">
              <div className="text-xs uppercase text-neutral-600">
                1-year value
              </div>
              <div
                className={`mt-1 text-base font-semibold ${forecastDelta >= 0 ? "text-emerald-300" : "text-red-300"}`}
              >
                {forecastDelta >= 0 ? "+" : ""}
                {points(forecastDelta)}
              </div>
              <div className="text-xs text-neutral-600">forecast means</div>
            </div>
            <div className="rounded-md bg-neutral-950 p-2.5">
              <div className="text-xs uppercase text-neutral-600">
                Market value
              </div>
              <div
                className={`mt-1 text-base font-semibold ${marketDelta >= 0 ? "text-emerald-300" : "text-red-300"}`}
              >
                {marketDelta >= 0 ? "+" : ""}
                {points(marketDelta)}
              </div>
              <div className="text-xs text-neutral-600">
                current market inventory
              </div>
            </div>
          </div>

          <div className="mt-2 rounded-md border border-neutral-800 bg-neutral-950/60 px-2.5 py-2 text-xs text-neutral-600">
            Trade-partner lineup is also updated in the league simulation:{" "}
            {otherName} {otherBeforePpg?.toFixed(1) ?? "—"} → {otherAfterPpg?.toFixed(1) ?? "—"}{" "}
            projected points/week.
          </div>

          {scenario ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-md border border-neutral-800 bg-neutral-950 p-3">
                <div className="text-xs uppercase tracking-wide text-neutral-600">
                  Playoff probability
                </div>
                <div className="mt-1 text-lg font-semibold text-neutral-100">
                  {formatSeasonOdds(baselinePlayoff, seasonStatus, "playoff")} →{" "}
                  {formatSeasonOdds(scenario.playoffProbability, seasonStatus, "playoff")}
                </div>
                <div
                  className={
                    scenario.playoffProbability >= baselinePlayoff
                      ? "text-xs text-emerald-300"
                      : "text-xs text-red-300"
                  }
                >
                  {signed(
                    (scenario.playoffProbability - baselinePlayoff) * 100,
                    1,
                  )}{" "}
                  pts
                </div>
              </div>
              <div className="rounded-md border border-neutral-800 bg-neutral-950 p-3">
                <div className="text-xs uppercase tracking-wide text-neutral-600">
                  Championship probability
                </div>
                <div className="mt-1 text-lg font-semibold text-neutral-100">
                  {formatSeasonOdds(baselineTitle, seasonStatus, "title")} →{" "}
                  {formatSeasonOdds(scenario.championshipProbability, seasonStatus, "title")}
                </div>
                <div
                  className={
                    scenario.championshipProbability >= baselineTitle
                      ? "text-xs text-emerald-300"
                      : "text-xs text-red-300"
                  }
                >
                  {signed(
                    (scenario.championshipProbability - baselineTitle) * 100,
                    1,
                  )}{" "}
                  pts
                </div>
              </div>
            </div>
          ) : null}

          <p className="mt-3 text-xs leading-4 text-neutral-600">
            {scenario ? "The same season simulation uses each team’s change in optimal lineup strength. A trade cannot undo elimination or a completed playoff result." : "Odds changes require a verified schedule and complete projected lineups for both teams before and after the trade."}
          </p>
        </section>
      ) : null}
    </div>
  );
}
