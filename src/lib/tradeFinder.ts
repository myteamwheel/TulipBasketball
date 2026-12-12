import { resolveTradeTeam, tradeFinderCacheKey, tradeSnapshotIsReusable } from "@/lib/tradeTeamSelection";
import { recentRead } from "@/lib/recentRead";
import { getCachedDynastyBoysSimulation } from "@/lib/leagueSimulation";
import { getDecisionGradePredictiveModels } from "@/lib/predictiveSafety";
import { getProjectionDashboardData } from "@/lib/weeklyProjection";
import { boundedTradeFitScore, packageMotive, preservesStartingQuarterbacks, rosterCutsRequired } from "@/lib/tradeEligibility";
import { prisma } from "@/lib/prisma";
import { MARKET_SOURCE_MAX_AGE_MS, SLEEPER_LEAGUE_ID } from "@/lib/config";
import {
  getAllCurrentRosterEntries,
  getAllManagers,
  getPrimaryManager,
} from "@/lib/queries";
import { computeMarketDataForPlayers } from "@/lib/metrics";
import { computeAllTeamValuations, getLatestSlotMap } from "@/lib/teamMetrics";
import { getFreshCurrentMarketMix } from "@/lib/currentMarket";
import { getLatestMarketSourceStatuses } from "@/lib/marketSources";
import { calculatePackageTradeValue } from "@/lib/tradeValue";
import { publicTeamName } from "@/lib/publicIdentity";
import {
  blocksOutgoing,
  ensureInitialOrlandoStrategyDefaults,
  getPlayerStrategies,
  outgoingAdjustment,
  targetAdjustment,
  type StrategyStatus,
} from "@/lib/strategy";
const POSITIONS = ["QB", "RB", "WR", "TE"] as const;
type Position = (typeof POSITIONS)[number];
export type TradeFinderAsset = {
  id: string;
  assetType: "player" | "pick";
  name: string;
  position: string;
  value: number;
  slot: string;
};
export type TradeCalculatorAsset = TradeFinderAsset & {
  managerId: string;
  managerName: string;
  nflTeam: string | null;
  consensusValue: number | null;
  isStale: boolean;
};
export type TradeFinderOffer = {
  give: TradeFinderAsset[];
  get: TradeFinderAsset[];
  giveRawValue: number;
  getRawValue: number;
  giveAdjustedValue: number;
  getAdjustedValue: number;
  rawEdge: number;
  adjustedEdge: number;
  valueBalance: number;
  packageQuality: "STRONG" | "WORKABLE";
  ownerNeedMatch: string[];
  rosterCuts?: { team: number; partner: number };
};
export type TradeFinderTarget = {
  id: string;
  name: string;
  position: string;
  nflTeam: string | null;
  ownerName: string;
  ownerId: string;
  value: number;
  consensusValue: number | null;
  change30d: number | null;
  change30dPercent: number | null;
  fitScore: number;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  tags: string[];
  ownerNeeds: Position[];
  why: string;
  offers: TradeFinderOffer[];
};
export type TradeFinderData = {
  computedAt: string;
  targets: TradeFinderTarget[];
  shopMatches: { assetId: string; target: TradeFinderTarget; offer: TradeFinderOffer }[];
  orlandoNeeds: { position: string; leagueRank: number; note: string }[];
  playerTradeChipCount: number;
  pickTradeChipCount: number;
  shopEligibleAssetIds: string[];
  primaryManagerId: string;
  primaryManagerName: string;
  managers: { id: string; name: string }[];
  calculatorAssets: TradeCalculatorAsset[];
  ktcStale: boolean;
  ktcObservedAt: string | null;
  ktcSourceUpdatedAt?: string | null;
  pickMarketAvailable: boolean;
  rankingComplete: boolean;
  targetCount: number;
};
type LiveAsset = TradeCalculatorAsset & {
  change30d: number | null;
  change30dPercent: number | null;
};
type Valuations = Awaited<ReturnType<typeof computeAllTeamValuations>>;
function managerPositionRank(
  managerId: string,
  position: Position,
  valuations: Valuations,
) {
  const ranked = [...valuations].sort(
      (a, b) =>
        (b.positionalStarterValue[position] ?? 0) -
        (a.positionalStarterValue[position] ?? 0),
    ),
    index = ranked.findIndex((v) => v.managerId === managerId);
  return index >= 0 ? index + 1 : ranked.length;
}
function rankedPositionNeeds(managerId: string, valuations: Valuations) {
  return POSITIONS.map((position) => ({
    position,
    rank: managerPositionRank(managerId, position, valuations),
  })).sort((a, b) => b.rank - a.rank || a.position.localeCompare(b.position));
}
function needsForManager(
  managerId: string,
  valuations: Valuations,
): Position[] {
  return rankedPositionNeeds(managerId, valuations)
    .slice(0, 2)
    .map((row) => row.position);
}
function combinations(chips: LiveAsset[]): LiveAsset[][] {
  const pool = chips,
    result: LiveAsset[][] = pool.map((chip) => [chip]);
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++) result.push([pool[i], pool[j]]);
  const triplePool = pool.slice(0, 18);
  for (let i = 0; i < triplePool.length; i++)
    for (let j = i + 1; j < triplePool.length; j++)
      for (let k = j + 1; k < triplePool.length; k++) {
        const trio = [triplePool[i], triplePool[j], triplePool[k]];
        if (
          trio.some((a) => a.assetType === "pick") ||
          trio.every((a) => a.value >= 1000)
        )
          result.push(trio);
      }
  return result;
}
function cleanAsset(a: LiveAsset): TradeFinderAsset {
  const { id, assetType, name, position, value, slot } = a;
  return { id, assetType, name, position, value, slot };
}
const isActivePlayer = (asset: LiveAsset) => asset.assetType === "player" && !["IR", "TAXI"].includes(asset.slot);

function preparePackages(chips: LiveAsset[], strategies: Map<string, StrategyStatus>) {
  return combinations(chips).map(give => ({
    give,
    givePackage: calculatePackageTradeValue(give),
    active: give.filter(isActivePlayer).length,
    players: give.filter(asset => asset.assetType === "player").length,
    strategyBonus: give.reduce((sum, asset) => sum + outgoingAdjustment(strategies.get(asset.id)), 0),
  })).sort((a, b) => a.givePackage.adjustedValue - b.givePackage.adjustedValue);
}
function offerCandidates(
  target: LiveAsset,
  chips: ReturnType<typeof preparePackages>,
  ownerAssets: LiveAsset[],
  ownerNeeds: Position[],
  primaryActive: number,
  ownerActive: number,
  activeLimit: number,
  plausible: (give: LiveAsset[], get: LiveAsset[]) => boolean,
): TradeFinderOffer[] {
  const secondaries = ownerAssets
    .filter(asset => asset.id !== target.id && asset.value >= 350 && asset.value <= 5800)
    .sort((a, b) => a.value - b.value)
    .slice(0, 22);
  const candidates = [];
  for (const get of [[target], ...secondaries.map(asset => [target, asset])]) {
    const getPackage = calculatePackageTradeValue(get);
    const incoming = get.filter(asset => asset.assetType === "player").length;
    const outgoing = get.filter(isActivePlayer).length;
    // Packages are price-sorted. Lower-bound search skips offers that cannot
    // pass the value range, before evaluating roster fit and team motives.
    let first = 0;
    let end = chips.length;
    while (first < end) {
      const middle = Math.floor((first + end) / 2);
      if (chips[middle].givePackage.adjustedValue / getPackage.adjustedValue < .88) first = middle + 1;
      else end = middle;
    }
    for (let index = first; index < chips.length; index++) {
      const { give, givePackage, active, players, strategyBonus } = chips[index];
      const ratio = givePackage.adjustedValue / getPackage.adjustedValue;
      if (ratio > 1.17) break;
      const team = rosterCutsRequired(primaryActive, active, incoming, activeLimit);
      const partner = rosterCutsRequired(ownerActive, outgoing, players, activeLimit);
      if (team === null || partner === null || !plausible(give, get)) continue;
      const ownerNeedMatch = [...new Set(give.map(asset => asset.position).filter(position => ownerNeeds.includes(position as Position)))];
      const rankScore = Math.abs(givePackage.adjustedValue - getPackage.adjustedValue) - ownerNeedMatch.length * 425
        + strategyBonus + Math.max(0, give.length - 2) * 120 + (get.length - 1) * 90;
      candidates.push({ give, get, givePackage, getPackage, ownerNeedMatch, ratio, rankScore, rosterCuts: { team, partner } });
    }
  }
  candidates.sort((a, b) => (a.rosterCuts.team + a.rosterCuts.partner) - (b.rosterCuts.team + b.rosterCuts.partner) || a.rankScore - b.rankScore);
  const selected: typeof candidates = [],
    seen = new Set<string>();
  for (const c of candidates) {
    const key = `${c.give
      .map((a) => a.id)
      .sort()
      .join(":")}=>${c.get
      .map((a) => a.id)
      .sort()
      .join(":")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(c);
    if (selected.length === 3) break;
  }
  return selected.map(
    ({ give, get, givePackage, getPackage, ownerNeedMatch, ratio, rosterCuts }) => ({
      give: give.map(cleanAsset),
      get: get.map(cleanAsset),
      giveRawValue: givePackage.rawValue,
      getRawValue: getPackage.rawValue,
      giveAdjustedValue: givePackage.adjustedValue,
      getAdjustedValue: getPackage.adjustedValue,
      rawEdge: getPackage.rawValue - givePackage.rawValue,
      adjustedEdge: getPackage.adjustedValue - givePackage.adjustedValue,
      valueBalance: Math.min(ratio, 1 / ratio) * 100,
      packageQuality: ratio >= 0.96 && ratio <= 1.08 ? "STRONG" : "WORKABLE",
      ownerNeedMatch,
      rosterCuts,
    }),
  );
}
function dataConfidence(
  target: LiveAsset,
  offers: TradeFinderOffer[],
  ktcStale: boolean,
  rankingComplete: boolean,
): "HIGH" | "MEDIUM" | "LOW" {
  if (ktcStale || target.isStale || !offers.length || !rankingComplete)
    return "LOW";
  if (target.consensusValue !== null && target.change30dPercent !== null)
    return "HIGH";
  if (target.consensusValue !== null || target.change30dPercent !== null)
    return "MEDIUM";
  return "LOW";
}
async function loadTradeInputs() {
  const [entries, managers, defaultManager, valuations, slotMap, league, marketStatuses, simulation, weekly] = await Promise.all([
    getAllCurrentRosterEntries(), getAllManagers(), getPrimaryManager(), computeAllTeamValuations(), getLatestSlotMap(),
    prisma.league.findFirst({ where: { sleeperId: SLEEPER_LEAGUE_ID }, select: { settings: true, season: true } }),
    getLatestMarketSourceStatuses(), getCachedDynastyBoysSimulation(),
    getProjectionDashboardData(false, false).catch(() => null),
  ]);
  const playerIds = entries.map(entry => entry.playerId);
  const [market, mix, models] = await Promise.all([
    computeMarketDataForPlayers(playerIds), getFreshCurrentMarketMix(playerIds), getDecisionGradePredictiveModels(playerIds),
  ]);
  return { entries, managers, defaultManager, valuations, slotMap, league, marketStatuses, simulation, weekly, playerIds, market, mix, models };
}

const getSharedTradeInputs = recentRead(loadTradeInputs, 120_000);

export async function buildTradeFinderData(managerId?: string, freshInputs = false): Promise<TradeFinderData | null> {
  const { entries, managers, defaultManager, valuations, slotMap, league, marketStatuses, simulation, weekly, playerIds, market, mix, models } =
    await (freshInputs ? loadTradeInputs() : getSharedTradeInputs());
  if (!defaultManager) return null;
  const selectedId = resolveTradeTeam(managers, managerId, defaultManager.id);
  const primary = managers.find(manager => manager.id === selectedId) ?? defaultManager;
  const primaryEntries = entries.filter((e) => e.managerId === primary.id);
  const isOrlando = primary.id === defaultManager.id;
  if (isOrlando) await ensureInitialOrlandoStrategyDefaults(primary.id, primaryEntries);
  const strategies = isOrlando ? await getPlayerStrategies(playerIds) : new Map<string, StrategyStatus>();
  const assets: LiveAsset[] = entries
    .map((entry) => {
      const pm = market.get(entry.playerId)!,
        cm = mix.get(entry.playerId);
      return {
        id: entry.player.id,
        assetType: "player" as const,
        name: entry.player.fullName,
        position: entry.player.position,
        value: pm.currentValue ?? 0,
        slot: slotMap.get(`${entry.managerId}:${entry.playerId}`) ?? "BENCH",
        managerId: entry.managerId,
        managerName: publicTeamName(entry.manager),
        nflTeam: entry.player.nflTeam,
        consensusValue: cm?.consensusValue ?? null,
        isStale: pm.isStale,
        change30d: pm.change30d?.points ?? null,
        change30dPercent: pm.change30d?.percent ?? null,
      };
    })
    .filter((a) => a.value > 0);
  let activeRosterLimit = 24;
  try {
    const settings = league?.settings ? JSON.parse(league.settings) : null;
    const positions = settings?.roster_positions;
    if (Array.isArray(positions) && positions.length) activeRosterLimit = positions.filter((p: string) => !["IR", "TAXI"].includes(p)).length;
  } catch {}
  const allPickAssets: LiveAsset[] = valuations.flatMap(v => v.draftPicks.map(p => ({
    id: p.id, assetType: "pick" as const, name: p.label, position: "PICK", value: p.value,
    slot: "PICK", managerId: v.managerId, managerName: v.teamName, nflTeam: null,
    consensusValue: null, isStale: v.draftMarketStale || v.draftOwnershipStale,
    change30d: null, change30dPercent: null,
  })));
  const windows = new Map(simulation.rows.map(row => [row.managerId, row.window]));
  const projected = new Set((weekly?.current ?? []).filter(row => row.projectedFantasyPoints > 0).map(row => row.playerId));
  const eligible = (asset: LiveAsset) => {
    if (asset.isStale) return false;
    if (asset.assetType === "pick") return true;
    const model = models.get(asset.id);
    const prospect = model?.draftYear != null && model.draftYear >= Number(weekly?.season ?? league?.season ?? new Date().getFullYear()) - 1 && (model.draftRound ?? 99) <= 3;
    return !!asset.nflTeam && (projected.has(asset.id) || prospect || asset.value >= 2200);
  };
  const activeCounts = new Map<string, number>();
  for (const entry of entries) {
    if (!["IR", "TAXI"].includes(slotMap.get(`${entry.managerId}:${entry.playerId}`) ?? "BENCH")) {
      activeCounts.set(entry.managerId, (activeCounts.get(entry.managerId) ?? 0) + 1);
    }
  }
  const activeCount = (id: string) => activeCounts.get(id) ?? 0;
  const managerNeeds = new Map(managers.map(manager => [manager.id, needsForManager(manager.id, valuations)]));
  const evidence = (managerId: string, asset: LiveAsset) => ({
    isPick: asset.assetType === "pick",
    age: models.get(asset.id)?.age ?? null,
    position: asset.position,
    hasProjection: projected.has(asset.id),
    value: asset.value,
    needed: managerNeeds.get(managerId)?.includes(asset.position as Position) ?? false,
  });
  const motive = (managerId: string, incoming: LiveAsset[], outgoing: LiveAsset[]) => packageMotive(
    windows.get(managerId) ?? "MIDDLE", incoming.map(asset => evidence(managerId, asset)), outgoing.map(asset => evidence(managerId, asset)),
  );
  const weeklyQuarterbacks = new Map<string, number>();
  for (const asset of assets) {
    if (asset.position === "QB" && projected.has(asset.id)) weeklyQuarterbacks.set(asset.managerId, (weeklyQuarterbacks.get(asset.managerId) ?? 0) + 1);
  }
  const losesStartingQuarterback = (managerId: string, incoming: LiveAsset[], outgoing: LiveAsset[]) => !preservesStartingQuarterbacks(
    weeklyQuarterbacks.get(managerId) ?? 0,
    outgoing.filter(asset => asset.position === "QB" && asset.slot === "STARTER" && projected.has(asset.id)).length,
    incoming.filter(asset => asset.position === "QB" && projected.has(asset.id)).length,
  );
  const plausible = (ownerId: string, give: LiveAsset[], get: LiveAsset[]) =>
    !losesStartingQuarterback(primary.id, get, give) && !losesStartingQuarterback(ownerId, give, get)
    && !!motive(primary.id, get, give) && !!motive(ownerId, give, get);
  const primaryPlayers = assets
      .filter((a) => a.managerId === primary.id)
      .sort((a, b) => b.value - a.value),
    playerChips = primaryPlayers
      .filter(
        (a) =>
          eligible(a) && !blocksOutgoing(strategies.get(a.id)) && a.value >= 500,
      )
      .sort(
        (a, b) =>
          a.value +
          outgoingAdjustment(strategies.get(a.id)) -
          (b.value + outgoingAdjustment(strategies.get(b.id))),
      ),
    pickChips = allPickAssets.filter((a) => a.managerId === primary.id && eligible(a)),
    chips = [...playerChips, ...pickChips].sort((a, b) => b.value - a.value),
    rankingComplete = valuations.every((v) => v.capitalComplete),
    orlandoNeeds = rankedPositionNeeds(primary.id, valuations)
      .slice(0, 3)
      .map(({ position, rank }) => ({
        position,
        leagueRank: rank,
        note: `#${rank} of ${valuations.length} in start-eligible ${position} market capital${rankingComplete ? "" : " · provisional because some league players lack KTC"}`,
      })),
    ktcStale = marketStatuses.KTC.stale,
    targetUniverse = [...assets, ...allPickAssets].filter(asset => eligible(asset) && strategies.get(asset.id) !== "AVOID");
  const prepared = ktcStale ? [] : preparePackages(chips, strategies);
  const protectedStarter = (asset: LiveAsset) => asset.position === "QB" && asset.slot === "STARTER" &&
    windows.get(asset.managerId) === "CONTENDER" && managerPositionRank(asset.managerId, "QB", valuations) <= 4;
  const targetPool = targetUniverse.filter(asset => asset.managerId !== primary.id && asset.value >= 1500
    && (asset.assetType === "pick" || POSITIONS.includes(asset.position as Position)) && !protectedStarter(asset));
  const availableByManager = new Map(managers.map(manager => [manager.id, targetUniverse.filter(asset => asset.managerId === manager.id && !protectedStarter(asset))]));
  const targets = ktcStale
    ? []
    : targetPool
        .map((target) => {
          const position = target.position as Position,
            ownerNeeds = managerNeeds.get(target.managerId) ?? [],
            ownerValuation = valuations.find(
              (v) => v.managerId === target.managerId,
            ),
            ownerPosRank = target.assetType === "pick" ? 0 : managerPositionRank(target.managerId, position, valuations),
            ownerHasSurplus =
              ownerPosRank > 0 && ownerPosRank <= 4 &&
              (ownerValuation?.positionalDepthValue[position] ?? 0) >= 1500,
            ownerAssets = availableByManager.get(target.managerId) ?? [],
            primaryActive = activeCount(primary.id),
            ownerActive = activeCount(target.managerId),
            offers = offerCandidates(
              target,
              prepared,
              ownerAssets,
              ownerNeeds,
              primaryActive,
              ownerActive,
              activeRosterLimit,
              (give, get) => plausible(target.managerId, give, get),
            );
          if (!offers.length) return null;
          const tags: string[] = [];
          const rank = target.assetType === "pick" ? 0 : managerPositionRank(primary.id, position, valuations);
          let score = 35 + targetAdjustment(strategies.get(target.id));
          score += Math.max(0, Math.min(24, (rank - 3) * 3));
          if (rank >= 8) tags.push(`${publicTeamName(primary)} #${rank} ${position}`);
          if (target.value >= 2500 && target.value <= 6500) score += 8;
          else if (target.value <= 7600) score += 4;
          if (target.change30dPercent !== null && target.change30dPercent < 0) {
            score += Math.min(6, Math.abs(target.change30dPercent) / 2.5);
            tags.push("Valid 30d dip");
          }
          if (
            target.consensusValue !== null &&
            target.consensusValue > target.value * 1.04
          ) {
            score += 5;
            tags.push("Trusted market > KTC");
          }
          if (ownerHasSurplus) {
            score += 8;
            tags.push(`Owner strong/deep at ${position}`);
          }
          const best = offers[0];
          score -= (best.rosterCuts?.team ?? 0) * 3 + (best.rosterCuts?.partner ?? 0) * 4;
          if (best.packageQuality === "STRONG") score += 10;
          if (best.ownerNeedMatch.length) {
            score += 7;
            tags.push(`Package fits ${target.managerName}`);
          }
          if (
            offers.some(
              (o) =>
                o.give.some((a) => a.assetType === "pick") ||
                o.get.some((a) => a.assetType === "pick"),
            )
          )
            tags.push("Pick structure available");
          if (offers.some((o) => o.get.length > 1))
            tags.push("Multi-asset return available");
          const confidence = dataConfidence(
              target,
              offers,
              ktcStale,
              rankingComplete,
            ),
            fitScore = boundedTradeFitScore(score),
            movementText =
              target.change30dPercent === null
                ? "No decision-grade 30-day trend is available"
                : `KTC is ${target.change30dPercent >= 0 ? "up" : "down"} ${Math.abs(target.change30dPercent).toFixed(1)}% over a valid 30-day window`;
          return {
            id: target.id,
            name: target.name,
            position: target.position,
            nflTeam: target.nflTeam,
            ownerName: target.managerName,
            ownerId: target.managerId,
            value: target.value,
            consensusValue: target.consensusValue,
            change30d: target.change30d,
            change30dPercent: target.change30dPercent,
            fitScore,
            confidence,
            tags: [...new Set(tags)].slice(0, 5),
            ownerNeeds,
            why: `${motive(primary.id, best.get as LiveAsset[], best.give as LiveAsset[])} ${target.managerName}: ${motive(target.managerId, best.give as LiveAsset[], best.get as LiveAsset[])} ${rank ? `${publicTeamName(primary)} ranks #${rank} at ${position} in start-eligible dynasty capital${rankingComplete ? "" : " (provisional)"}.` : "The pick adds draft flexibility."} ${target.managerName}'s weakest market-capital groups include ${ownerNeeds.join(" / ")}. ${movementText}.`,
            offers,
          } satisfies TradeFinderTarget;
        })
        .filter((t): t is TradeFinderTarget => t !== null)
        .sort((a, b) => b.fitScore - a.fitScore || b.value - a.value);
  const calculatorAssets: TradeCalculatorAsset[] = [...assets, ...allPickAssets]
    .filter((a) => a.assetType === "pick" || !a.isStale)
    .map(({ change30d, change30dPercent, ...asset }) => {
      void change30d;
      void change30dPercent;
      return asset;
    })
    .sort(
      (a, b) => a.managerName.localeCompare(b.managerName) || b.value - a.value,
    );
  const shopMatches = ktcStale
    ? []
    : playerChips.flatMap((give) =>
        assets
          .filter((get) => get.managerId !== primary.id && eligible(get) && !protectedStarter(get) && strategies.get(get.id) !== "AVOID" && get.value >= 500 && rosterCutsRequired(activeCount(primary.id), Number(isActivePlayer(give)), 1, activeRosterLimit) === 0 && rosterCutsRequired(activeCount(get.managerId), Number(isActivePlayer(get)), 1, activeRosterLimit) === 0 && plausible(get.managerId, [give], [get]))
          .map((get) => {
            const givePackage = calculatePackageTradeValue([give]);
            const getPackage = calculatePackageTradeValue([get]);
            const ratio = givePackage.adjustedValue / Math.max(1, getPackage.adjustedValue);
            const ownerNeeds = managerNeeds.get(get.managerId) ?? [];
            const offer: TradeFinderOffer = {
              give: [cleanAsset(give)], get: [cleanAsset(get)],
              giveRawValue: givePackage.rawValue, getRawValue: getPackage.rawValue,
              giveAdjustedValue: givePackage.adjustedValue, getAdjustedValue: getPackage.adjustedValue,
              rawEdge: getPackage.rawValue - givePackage.rawValue,
              adjustedEdge: getPackage.adjustedValue - givePackage.adjustedValue,
              valueBalance: Math.min(ratio, 1 / ratio) * 100,
              packageQuality: ratio >= .94 && ratio <= 1.06 ? "STRONG" : "WORKABLE",
              ownerNeedMatch: ownerNeeds.includes(give.position as Position) ? [give.position] : [],
            };
            const target: TradeFinderTarget = {
              id: get.id, name: get.name, position: get.position, nflTeam: get.nflTeam,
              ownerName: get.managerName, ownerId: get.managerId, value: get.value,
              consensusValue: get.consensusValue, change30d: get.change30d,
              change30dPercent: get.change30dPercent, fitScore: 0,
              confidence: !rankingComplete ? "LOW" : get.consensusValue === null ? "MEDIUM" : "HIGH", tags: [],
              ownerNeeds, why: `${motive(primary.id, [get], [give])} ${get.managerName}: ${motive(get.managerId, [give], [get])}`, offers: [offer],
            };
            return { assetId: give.id, target, offer, ratio };
          })
          .filter((match) => match.ratio >= .82 && match.ratio <= 1.22)
          .sort((a, b) => b.offer.valueBalance - a.offer.valueBalance || b.target.value - a.target.value)
          .slice(0, 12)
          .map((match) => ({ assetId: match.assetId, target: match.target, offer: match.offer })),
      );
  return {
    computedAt: new Date().toISOString(),
    targets,
    shopMatches,
    orlandoNeeds,
    playerTradeChipCount: playerChips.length,
    pickTradeChipCount: pickChips.length,
    shopEligibleAssetIds: chips.map((a) => a.id),
    primaryManagerId: primary.id,
    primaryManagerName: publicTeamName(primary),
    managers: managers.map((m) => ({ id: m.id, name: publicTeamName(m) })),
    calculatorAssets,
    ktcStale,
    ktcObservedAt: marketStatuses.KTC.observedAt,
    ktcSourceUpdatedAt: marketStatuses.KTC.sourceUpdatedAt,
    pickMarketAvailable: valuations.some(value => value.draftMarketAvailable && !value.draftMarketStale && !value.draftOwnershipStale),
    rankingComplete,
    targetCount: targetPool.length,
  };
}

async function ensureTradeFinderCache() {
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "TradeFinderCache" (id text PRIMARY KEY, "computedAt" timestamptz NOT NULL DEFAULT now(), data jsonb NOT NULL)`);
}

// Cache each perspective separately so one team's offers cannot be served to another.
export async function refreshTradeFinderCache(managerId?: string, freshInputs = true): Promise<TradeFinderData | null> {
  const data = await buildTradeFinderData(managerId, freshInputs);
  if (!data) return null;
  await ensureTradeFinderCache();
  await prisma.$executeRawUnsafe(`INSERT INTO "TradeFinderCache" (id, "computedAt", data) VALUES ($1, now(), $2::jsonb) ON CONFLICT (id) DO UPDATE SET "computedAt"=now(), data=EXCLUDED.data`, tradeFinderCacheKey(data.primaryManagerId), JSON.stringify(data));
  return data;
}

export async function getTradeFinderData(managerId?: string): Promise<TradeFinderData | null> {
  const [defaultManager, managers] = await Promise.all([getPrimaryManager(), getAllManagers()]);
  if (!defaultManager) return null;
  const selectedId = resolveTradeTeam(managers, managerId, defaultManager.id);
  await ensureTradeFinderCache();
  const [rows, latestRun] = await Promise.all([
    prisma.$queryRaw<Array<{ data: TradeFinderData; computedAt: Date }>>`
      SELECT data, "computedAt" FROM "TradeFinderCache" WHERE id = ${tradeFinderCacheKey(selectedId)}
    `,
    prisma.refreshRun.findFirst({
      where: {
        league: { sleeperId: SLEEPER_LEAGUE_ID },
        finishedAt: { not: null },
        OR: [{ sleeperSyncOk: true }, { ktcSyncOk: true }],
      },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    }),
  ]);
  const row = rows[0];
  const now = Date.now();
  const latestRefreshStartedAt = latestRun?.startedAt.getTime() ?? 0;
  if (row && tradeSnapshotIsReusable({
    // This is when inputs finished building, not when the row was written.
    computedAt: Date.parse(row.data.computedAt),
    marketAt: Date.parse(row.data.ktcSourceUpdatedAt ?? row.data.ktcObservedAt ?? ""),
    marketStale: row.data.ktcStale,
  }, { now, latestRefreshStartedAt, marketMaxAgeMs: MARKET_SOURCE_MAX_AGE_MS })) {
    return row.data;
  }
  // A just-completed refresh can supersede the in-process inputs as well.
  return refreshTradeFinderCache(selectedId, now - latestRefreshStartedAt < 120_000);
}
