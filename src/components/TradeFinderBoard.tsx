"use client";
import Link from "next/link";
import { useState } from "react";
import type { TradeFinderData, TradeFinderOffer } from "@/lib/tradeFinder";
import TradeRosterCuts from "./TradeRosterCuts";
import TradeCalculator from "@/components/TradeCalculator";
const points = (v: number) => Math.round(v).toLocaleString("en-US"),
  signed = (v: number) =>
    `${v > 0 ? "+" : v < 0 ? "" : "±"}${Math.round(v).toLocaleString("en-US")}`;
type AssetView = {
  id: string;
  assetType?: "player" | "pick";
  name: string;
  position: string;
  value: number;
};
function Asset({ asset }: { asset: AssetView }) {
  const body = (
      <>
        <span className="text-[9px] text-neutral-600">{asset.position}</span>
        <span className="truncate text-[11px] font-medium text-neutral-100">
          {asset.name}
        </span>
        <span className="text-[9px] tabular-nums text-neutral-600">
          {points(asset.value)}
        </span>
      </>
    ),
    cls =
      "inline-flex max-w-full items-center gap-1.5 rounded-md border border-neutral-800 bg-neutral-950 px-2 py-1.5";
  return asset.assetType !== "pick" && !asset.id.startsWith("pick:") ? (
    <Link
      href={`/players/${asset.id}`}
      className={`${cls} hover:border-emerald-800`}
    >
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}
function Offer({ offer, teamName, teamId, partnerId, partnerName }: {
  offer: TradeFinderOffer; teamName: string; teamId: string; partnerId: string; partnerName: string;
}) {
  const edgeClass =
    offer.adjustedEdge > 0
      ? "text-emerald-300"
      : offer.adjustedEdge < 0
        ? "text-red-300"
        : "text-neutral-300";
  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
      <div className="grid gap-3 lg:grid-cols-[1fr_32px_1fr_180px] lg:items-center">
        <div>
          <div className="mb-1 text-[9px] uppercase tracking-wide text-red-300/70">
            {teamName} give
          </div>
          <div className="flex flex-wrap gap-1.5">
            {offer.give.map((a) => (
              <Asset key={a.id} asset={a} />
            ))}
          </div>
        </div>
        <div className="hidden text-center text-neutral-700 lg:block">→</div>
        <div>
          <div className="mb-1 text-[9px] uppercase tracking-wide text-emerald-300/70">
            {teamName} get
          </div>
          <div className="flex flex-wrap gap-1.5">
            {offer.get.map((a) => (
              <Asset key={a.id} asset={a} />
            ))}
          </div>
        </div>
        <div className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-2 text-right">
          <div className="text-[9px] uppercase tracking-wide text-neutral-600">
            {offer.packageQuality === "STRONG"
              ? "Strong value match"
              : "Workable value match"}
          </div>
          <div className="text-[9px] text-neutral-600">Within the accepted value range</div>
          <div
            className={`mt-1 text-xs font-semibold tabular-nums ${edgeClass}`}
          >
            {teamName} edge {signed(offer.adjustedEdge)}
          </div>
        </div>
      </div>
      {offer.rosterCuts && (offer.rosterCuts.team > 0 || offer.rosterCuts.partner > 0) ? <p className="mt-2 text-xs text-amber-300">
        Roster space required before this offer can process. {[
          offer.rosterCuts.team ? `${teamName} must free ${offer.rosterCuts.team} active ${offer.rosterCuts.team === 1 ? "spot" : "spots"}` : "",
          offer.rosterCuts.partner ? `trade partner must free ${offer.rosterCuts.partner} active ${offer.rosterCuts.partner === 1 ? "spot" : "spots"}` : "",
        ].filter(Boolean).join(" and ")}.
      </p> : null}
      <TradeRosterCuts adjustedEdge={offer.adjustedEdge}
        team={{ id: teamId, name: teamName, sends: offer.give, receives: offer.get }}
        partner={{ id: partnerId, name: partnerName, sends: offer.get, receives: offer.give }} />
    </div>
  );
}
const RESULT_PAGE_SIZE = 12;

export default function TradeFinderBoard({ data, initialTarget }: { data: TradeFinderData; initialTarget?: string }) {
  const [visibleCount, setVisibleCount] = useState(RESULT_PAGE_SIZE);
  const [targetFilter, setTargetFilter] = useState(initialTarget ?? "");
  const [mode, setMode] = useState<"targets" | "shop" | "calculator">(
      "targets",
    ),
    [position, setPosition] = useState("ALL"),
    [owner, setOwner] = useState("ALL"),
    [sort, setSort] = useState<"fit" | "value" | "dip" | "balance">("fit");
  const primaryAssets = data.calculatorAssets
      .filter((a) => a.managerId === data.primaryManagerId)
      .sort((a, b) => b.value - a.value),
    shopAssets = primaryAssets.filter((a) =>
      a.assetType === "player" && data.shopEligibleAssetIds.includes(a.id),
    ),
    [shopAsset, setShopAsset] = useState(shopAssets[0]?.id ?? ""),
    visible = data.targets
      .filter(
        (t) =>
          (!targetFilter || t.id === targetFilter) &&
          (position === "ALL" || t.position === position) &&
          (owner === "ALL" || t.ownerId === owner),
      )
      .sort((a, b) =>
        sort === "value"
          ? b.value - a.value
          : sort === "dip"
            ? (a.change30dPercent ?? 999) - (b.change30dPercent ?? 999)
            : sort === "balance"
              ? (b.offers[0]?.valueBalance ?? 0) -
                (a.offers[0]?.valueBalance ?? 0)
              : b.fitScore - a.fitScore || b.value - a.value,
      ),
    targetOwners = [
      ...data.managers.filter(team => team.id !== data.primaryManagerId).map(team => [team.id, team.name] as const),
    ],
    shopMatches = [
      ...data.shopMatches.filter(match => match.assetId === shopAsset),
      ...data.targets.flatMap(target => target.offers
        .filter(offer => offer.give.some(asset => asset.id === shopAsset) &&
          (offer.give.length > 1 || offer.get.length > 1 || target.position === "PICK" || (offer.rosterCuts?.team ?? 0) + (offer.rosterCuts?.partner ?? 0) > 0))
        .map(offer => ({ target, offer }))),
    ].sort((a, b) => (a.offer.rosterCuts?.team ?? 0) + (a.offer.rosterCuts?.partner ?? 0) -
      (b.offer.rosterCuts?.team ?? 0) - (b.offer.rosterCuts?.partner ?? 0) || b.offer.valueBalance - a.offer.valueBalance)
      .slice(0, RESULT_PAGE_SIZE),
    partners = [
      ...new Map(
        data.targets.map((t) => [
          t.ownerId,
          {
            id: t.ownerId,
            name: t.ownerName,
            needs: t.ownerNeeds,
            count: 0,
            best: 0,
          },
        ]),
      ).values(),
    ]
      .map((p) => {
        const rows = data.targets.filter((t) => t.ownerId === p.id);
        return {
          ...p,
          count: rows.length,
          best: Math.max(...rows.map((r) => r.fitScore)),
        };
      })
      .sort((a, b) => b.best - a.best || b.count - a.count)
      .slice(0, 6);
  return (
    <div className="min-w-0 space-y-4">
      <div className="inline-flex flex-wrap rounded-lg border border-neutral-800 bg-neutral-900 p-1">
        <button
          aria-pressed={mode === "targets"}
          onClick={() => setMode("targets")}
          className={`rounded-md px-3 py-1.5 text-xs ${mode === "targets" ? "bg-neutral-700 text-neutral-100" : "text-neutral-500"}`}
        >
          Target Finder
        </button>
        <button
          aria-pressed={mode === "shop"}
          onClick={() => setMode("shop")}
          className={`rounded-md px-3 py-1.5 text-xs ${mode === "shop" ? "bg-neutral-700 text-neutral-100" : "text-neutral-500"}`}
        >
          Shop an Asset
        </button>
        <button
          aria-pressed={mode === "calculator"}
          onClick={() => setMode("calculator")}
          className={`rounded-md px-3 py-1.5 text-xs ${mode === "calculator" ? "bg-neutral-700 text-neutral-100" : "text-neutral-500"}`}
        >
          Trade Calculator
        </button>
      </div>
      {mode === "calculator" ? (
        <TradeCalculator
          assets={data.calculatorAssets}
          managers={data.managers}
          primaryManagerId={data.primaryManagerId}
          primaryManagerName={data.primaryManagerName}
          ktcStale={data.ktcStale}
          pickMarketAvailable={data.pickMarketAvailable}
        />
      ) : mode === "shop" ? (
        <section className="space-y-3">
          <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
            <h2 className="text-sm font-semibold text-neutral-100">
              Who can realistically return value for this asset?
            </h2>
            <p className="mt-1 text-[10px] leading-4 text-neutral-500">
              These are direct player-for-player value matches for the selected
              asset, so it does not bury that player inside a larger package.
              Use the calculator for multi-player or pick structures.
            </p>
            {shopAssets.length ? (
              <select
                aria-label="Asset to shop"
                value={shopAsset}
                onChange={(e) => setShopAsset(e.target.value)}
                className="mt-3 h-9 w-full max-w-xl rounded-md border border-neutral-700 bg-neutral-950 px-2 text-xs text-neutral-200"
              >
                {shopAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.assetType === "pick" ? "PICK" : a.position} · {a.name} ·{" "}
                    {points(a.value)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-3 text-xs text-neutral-500">
                No assets are currently eligible for generated outgoing
                packages.
              </div>
            )}
          </div>
          {shopMatches.map(({ target, offer }, i) => (
            <details
              key={`${target.id}:${i}`}
              open={i === 0}
              className="rounded-xl border border-neutral-800 bg-neutral-900 p-3"
            >
              <summary className="cursor-pointer list-none text-sm font-semibold text-neutral-100">
                {target.name} from {target.ownerName}
              </summary>
              <div className="mb-2 flex items-center justify-between gap-3">
                <div>
                  {target.position === "PICK" ? <strong>{target.name}</strong> : <Link
                    href={`/players/${target.id}`}
                    className="text-sm font-semibold text-neutral-100 hover:text-emerald-300"
                  >
                    {target.name}
                  </Link>}
                  <div className="text-[10px] text-neutral-600">
                    {target.ownerName} · {target.position} · KTC{" "}
                    {points(target.value)}
                  </div>
                </div>
                <div className="text-[10px] text-neutral-500">{offer.give.length === 1 && offer.get.length === 1 ? "One-for-one offer" : "Package offer"}</div>
              </div>
              <Offer teamName={data.primaryManagerName} teamId={data.primaryManagerId} partnerId={target.ownerId} partnerName={target.ownerName} offer={offer} />
            </details>
          ))}
          {shopAsset && !shopMatches.length ? (
            <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-6 text-center text-xs text-neutral-500">
              No generated offers use this player. Try another asset or check a custom package in the calculator.
            </div>
          ) : null}
        </section>
      ) : (
        <>
          {data.ktcStale ? (
            <div className="rounded-lg border border-amber-900 bg-amber-950/20 p-3 text-xs text-amber-300">
              Generated recommendations are paused until current KTC refresh
              succeeds.
            </div>
          ) : null}
          {!data.rankingComplete ? (
            <div className="rounded-lg border border-amber-900/70 bg-amber-950/20 p-3 text-[10px] leading-4 text-amber-300">
              Market-strength ranks are provisional because at least one league
              roster contains a player with no KTC value. Missing value is not
              treated as zero.
            </div>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <div className="flex flex-wrap gap-1 rounded-lg border border-neutral-800 bg-neutral-900 p-1">
              {["ALL", "QB", "RB", "WR", "TE", "PICK"].map((f) => (
                <button
                  key={f}
                  aria-pressed={position === f}
                  onClick={() => { setPosition(f); setVisibleCount(RESULT_PAGE_SIZE); }}
                  className={`rounded-md px-3 py-1.5 text-[11px] ${position === f ? "bg-neutral-700 text-neutral-100" : "text-neutral-500"}`}
                >
                  {f === "ALL" ? "All assets" : f === "PICK" ? "Picks" : f}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter targets by team"
              value={owner}
              onChange={(e) => { setOwner(e.target.value); setVisibleCount(RESULT_PAGE_SIZE); }}
              className="h-9 rounded-md border border-neutral-800 bg-neutral-900 px-2 text-xs text-neutral-300"
            >
              <option value="ALL">All teams</option>
              {targetOwners.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort trade targets"
              value={sort}
              onChange={(e) => { setSort(e.target.value as typeof sort); setVisibleCount(RESULT_PAGE_SIZE); }}
              className="h-9 rounded-md border border-neutral-800 bg-neutral-900 px-2 text-xs text-neutral-300"
            >
              <option value="fit">Best fit</option>
              <option value="balance">Best package balance</option>
              <option value="dip">Largest valid 30d dip</option>
              <option value="value">Highest KTC</option>
            </select>
          </div>
          <section className="space-y-3" aria-label="Trade targets">
            {targetFilter ? <div className="rounded-lg border border-emerald-900 p-3 text-sm text-neutral-300">Focused on the selected Market Insights player. <button type="button" className="text-emerald-300 underline" onClick={() => { setTargetFilter(""); setVisibleCount(RESULT_PAGE_SIZE); }}>Show all targets</button>{!visible.length ? <p className="mt-2">No eligible offer is currently available for this player from the selected team. Choose another analyzing team or use the calculator.</p> : null}</div> : null}
            <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold text-neutral-100">Best trade targets</h2><p className="text-xs text-neutral-500">Showing {Math.min(visibleCount, visible.length)} of {visible.length} matching targets.</p></div></div>
            {visible.slice(0, visibleCount).map((t, index) => (
              <details
                key={t.id}
                open={index === 0}
                className="rounded-xl border border-neutral-800 bg-neutral-900 p-3 sm:p-4"
              >
                <summary className="cursor-pointer list-none text-sm font-semibold text-neutral-100">
                  {t.name} · {t.ownerName} · fit score {t.fitScore} · {t.offers.length} offer{t.offers.length === 1 ? "" : "s"}
                </summary>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {t.position === "PICK" ? <strong>{t.name}</strong> : <Link
                        href={`/players/${t.id}`}
                        className="text-base font-semibold text-neutral-100 hover:text-emerald-300"
                      >
                        {t.name}
                      </Link>}
                      <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400">
                        {t.position}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-neutral-500">
                      Owner {t.ownerName} · KTC {points(t.value)}
                      {t.consensusValue !== null
                        ? ` · trusted ${points(t.consensusValue)}`
                        : ""}
                      {t.change30dPercent !== null
                        ? ` · 30d ${t.change30dPercent >= 0 ? "+" : ""}${t.change30dPercent.toFixed(1)}%`
                        : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] uppercase tracking-wide text-neutral-600">
                      Trade fit
                    </div>
                    <div className="text-sm font-semibold text-neutral-200">
                      {t.confidence === "LOW" ? "Limited evidence" : t.fitScore >= 76
                        ? "High"
                        : t.fitScore >= 58
                          ? "Medium"
                          : "Low"}
                    </div>
                    <div className="text-[9px] text-neutral-600">
                      {t.confidence.toLowerCase()} data confidence
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {t.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-neutral-800 bg-neutral-950 px-2 py-1 text-[9px] text-neutral-400"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="mt-3 rounded-lg border border-neutral-800 bg-neutral-950/50 p-3">
                  <div className="text-[9px] uppercase tracking-wide text-neutral-600">
                    Why it surfaced
                  </div>
                  <p className="mt-1 text-[10px] leading-4 text-neutral-400">
                    {t.why}
                  </p>
                </div>
                <div className="mt-3 space-y-2">
                  {t.offers.map((o, i) => (
                    <Offer key={i} offer={o} teamName={data.primaryManagerName} teamId={data.primaryManagerId} partnerId={t.ownerId} partnerName={t.ownerName} />
                  ))}
                </div>
              </details>
            ))}
            {visibleCount < visible.length ? <button type="button" className="min-h-11 rounded border border-neutral-700 px-4 text-sm" onClick={() => setVisibleCount(count => count + RESULT_PAGE_SIZE)}>
              Show more targets ({Math.min(visibleCount + RESULT_PAGE_SIZE, visible.length)} of {visible.length})
            </button> : null}
            {!visible.length && !data.ktcStale ? (
              <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-6 text-center text-sm text-neutral-500">
                <strong className="block text-neutral-200">{data.targets.length ? "No matches for this selection" : "No recommended offers in the current market"}</strong>
                <p className="mt-2">{data.targets.length
                  ? `${data.targets.length} other targets have packages that meet the price, roster and team-fit checks.`
                  : `The search considered ${data.targetCount} eligible targets using ${data.playerTradeChipCount} players and ${data.pickTradeChipCount} owned picks. Each package needs a reason for both teams and a workable roster after any listed cuts.`}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {data.targets.length ? <button type="button" className="min-h-11 rounded border border-neutral-700 px-3" onClick={() => { setPosition("ALL"); setOwner("ALL"); setTargetFilter(""); setVisibleCount(RESULT_PAGE_SIZE); }}>Clear filters</button> : null}
                  <button type="button" className="min-h-11 rounded border border-neutral-700 px-3" onClick={() => setMode("calculator")}>Check a custom offer</button>
                </div>
              </div>
            ) : null}
          </section>
          <details className="rounded-lg border border-neutral-800 bg-neutral-900 p-3 text-xs text-neutral-400">
            <summary className="cursor-pointer font-semibold text-neutral-200">Market context and eligible offer pool</summary>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {data.orlandoNeeds.map((n, i) => <div key={n.position} className="rounded-lg border border-neutral-800 bg-neutral-950 p-3"><div className="font-semibold text-neutral-100">Market weakness #{i + 1}: {n.position}</div><div className="mt-1 text-neutral-500">{n.note}</div></div>)}
            </div>
            {partners.length ? <section className="mt-3"><h3 className="font-semibold text-neutral-200">Trade-partner map</h3><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{partners.map(p => <button key={p.id} aria-pressed={owner === p.id} onClick={() => { setOwner(p.id); setVisibleCount(RESULT_PAGE_SIZE); }} className="rounded-md bg-neutral-950 p-2.5 text-left hover:bg-neutral-800"><strong className="text-neutral-200">{p.name}</strong><span className="mt-1 block text-neutral-500">Needs {p.needs.join(" / ")} · {p.count} target matches</span></button>)}</div></section> : null}
            <p className="mt-3">Offer pool: {data.playerTradeChipCount} eligible {data.primaryManagerName} players and {data.pickTradeChipCount} verified owned picks. Packages can return multiple opposing assets and use up to three {data.primaryManagerName} pieces. Offers that require active roster cuts list the openings each team needs.</p>
          </details>
        </>
      )}
    </div>
  );
}
