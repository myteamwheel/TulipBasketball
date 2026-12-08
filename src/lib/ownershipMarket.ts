interface Quote { observedAt: Date; value: number }

export function analyzeOwnershipMarket(quotes: Quote[], start: Date | null, end: Date | null) {
  const valid = quotes.filter(q => q.value > 0 && Number.isFinite(q.value) && Number.isFinite(+q.observedAt));
  const owned = start && (!end || end > start)
    ? valid.filter(q => q.observedAt >= start && (!end || q.observedAt < end))
    : [];
  const high = owned.reduce<Quote | null>((peak, q) => !peak || q.value > peak.value ? q : peak, null);
  const low = owned.reduce<Quote | null>((floor, q) => !floor || q.value < floor.value ? q : floor, null);
  const acquisitionQuote = start ? valid.filter(q => q.observedAt < start).at(-1) ?? null : null;
  const disposalQuote = end ? owned.at(-1) ?? null : null;
  const latestOwned = owned.at(-1) ?? null;
  return { high, low, acquisitionQuote, disposalQuote, latestOwned, observations: owned.length };
}

export function ownershipCompletion(raw: string, sleeperId: string, rosterId: number, move: "adds" | "drops"): Date | null {
  try {
    const tx = JSON.parse(raw);
    if (tx?.status !== "complete" || tx[move]?.[sleeperId] !== rosterId ||
        !Number.isSafeInteger(tx.status_updated) || tx.status_updated <= 0)
      return null;
    return new Date(tx.status_updated);
  } catch {
    return null;
  }
}
