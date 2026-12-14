import type { BracketGame } from "./sleeper";

export interface SimulationTeamInput { id: string; mean: number; sd: number; baseWins: number; basePoints: number; ties?: number }
export interface SimulationWeek { pairs: Array<[string, string]> }
export interface SimulationContext {
  teams: SimulationTeamInput[];
  weeks: SimulationWeek[];
  playoffTeams: number;
  seed: number;
  bracket?: ChampionshipGame[];
}
export interface SimulationOutcome { teamId: string; expectedWins: number; expectedSeed: number; playoffProbability: number; championshipProbability: number }
type ChampionshipGame = { id: number; a: string | number; b: string | number; winner?: string };

// Follow only the path to first place. Sleeper includes third/fifth-place games
// and publishes a provisional bracket even before the regular season closes.
export function championshipPath(games: BracketGame[], ids: Map<number, string>, berths: number) {
  const final = games.find(g => g.p === 1);
  if (!final) return undefined;
  const result: ChampionshipGame[] = [];
  const visited = new Set<number>();
  const qualified = new Set<string>();
  function visit(id: number): boolean {
    const game = games.find(g => g.m === id);
    if (!game || visited.has(id)) return false;
    visited.add(id);
    const side = (team: number | null, source?: number) => {
      if (source != null) return visit(source) ? source : undefined;
      const name = team == null ? undefined : ids.get(team);
      if (name) qualified.add(name);
      return name;
    };
    const a = side(game.t1, game.t1_from?.w);
    const b = side(game.t2, game.t2_from?.w);
    const winner = game.w == null ? undefined : ids.get(game.w);
    if (!a || !b || (game.w != null && (!winner || (game.w !== game.t1 && game.w !== game.t2)))) return false;
    result.push({ id, a, b, winner });
    return true;
  }
  return visit(final.m) && qualified.size === berths && result.length === berths - 1 ? result : undefined;
}

function rngFactory(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function runLeagueSimulation(context: SimulationContext, iterations = 2500,
  overrides?: Record<string, { mean?: number; sd?: number }>): SimulationOutcome[] {
  const teams = context.teams.map(t => ({ ...t, ...overrides?.[t.id] }));
  const counts = new Map(teams.map(t => [t.id, { wins: 0, seeds: 0, playoffs: 0, titles: 0 }]));
  const byId = new Map(teams.map(t => [t.id, t]));
  const rng = rngFactory(context.seed);
  const sample = (id: string) => {
    const team = byId.get(id)!;
    const normal = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    return team.mean + normal * team.sd;
  };
  const play = (a: string, b: string) => sample(a) >= sample(b) ? a : b;
  const bracket = !context.weeks.length ? context.bracket : undefined;
  const qualified = new Set(bracket?.flatMap(g => [g.a, g.b]).filter(x => typeof x === "string"));

  for (let i = 0; i < iterations; i++) {
    const record = new Map(teams.map(t => [t.id, { wins: t.baseWins, points: t.basePoints }]));
    for (const week of context.weeks) {
      for (const [a, b] of week.pairs) {
        const x = sample(a), y = sample(b);
        record.get(a)!.points += x;
        record.get(b)!.points += y;
        record.get(x >= y ? a : b)!.wins++;
      }
    }
    const ranked = [...teams].sort((a, b) => {
      const ar = record.get(a.id)!, br = record.get(b.id)!;
      return br.wins - ar.wins + ((b.ties ?? 0) - (a.ties ?? 0)) / 2 || br.points - ar.points;
    });
    ranked.forEach((team, index) => {
      const c = counts.get(team.id)!;
      c.wins += record.get(team.id)!.wins;
      c.seeds += index + 1;
      if (bracket ? qualified.has(team.id) : index < context.playoffTeams) c.playoffs++;
    });
    let champion: string;
    if (bracket) {
      const winners = new Map<number, string>();
      const resolve = (side: string | number) => typeof side === "string" ? side : winners.get(side)!;
      for (const g of bracket) winners.set(g.id, g.winner ?? play(resolve(g.a), resolve(g.b)));
      champion = winners.get(bracket[bracket.length - 1].id)!;
    } else {
      // Fixed seeds: 1 faces the 4/5 winner and 2 faces the 3/6 winner.
      let field = ranked.slice(0, context.playoffTeams).map(t => t.id);
      while (field.length > 1) {
        const byes = 2 ** Math.ceil(Math.log2(field.length)) - field.length;
        const next = field.slice(0, byes);
        for (let j = byes; j < field.length / 2; j++) next.push(play(field[j], field[field.length - 1 - j]));
        field = next;
      }
      champion = field[0];
    }
    if (champion) counts.get(champion)!.titles++;
  }
  return teams.map(({ id }) => {
    const c = counts.get(id)!;
    return { teamId: id, expectedWins: c.wins / iterations, expectedSeed: c.seeds / iterations,
      playoffProbability: c.playoffs / iterations, championshipProbability: c.titles / iterations };
  });
}
