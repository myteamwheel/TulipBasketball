import { getAuditSnapshot } from "@/lib/audit";
import { AuditNotFoundError, isAuditSelector } from "@/lib/auditSelection";
import { encodeAuditCsv, frozenRows, leagueAudit, rollingLast15, type AuditRow } from "@/lib/leagueAssetAudit";
import { getLeagueHistory } from "@/lib/leagueHistory";
import { getVerifiedKtcRange, verifiedKtcArchive } from "@/lib/verifiedKtc";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const version = q.get("version");
  const table = q.get("table") ?? "";
  const player = q.get("player");
  if (version && version !== leagueAudit.version) return new Response("Unknown report version", { status: 404 });
  if (player && !/^\d{1,15}$/.test(player)) return new Response("Invalid player ID", { status: 400 });
  let rows: AuditRow[] | null = frozenRows(table);
  const run = q.get("run");
  const isSnapshot = ["saved-market-records", "saved-new-records", "saved-rolling-trades"].includes(table);
  if (isSnapshot) {
    if (!isAuditSelector(run)) return new Response("Invalid snapshot ID", { status: 400 });
    let data;
    try { data = await getAuditSnapshot(run); }
    catch (error) {
      if (error instanceof AuditNotFoundError) return new Response("Snapshot was not found", { status: 404 });
      throw error;
    }
    if (!data?.leagueMarketHistory) return new Response("This snapshot does not contain league market records.", { status: 404 });
    rows = table === "saved-market-records" ? data.leagueMarketHistory.marketRecords
      : table === "saved-new-records" ? data.leagueMarketHistory.newRecords : data.leagueMarketHistory.rollingTrades;
  }
  if (table === "opportunities") {
    const { liveLeagueOpportunities } = await import("@/lib/liveLeagueOpportunities");
    rows = await liveLeagueOpportunities();
  }
  if (table === "rolling-last-15" && !version) rows = rollingLast15(await getLeagueHistory());
  if (table === "player-prices" || table === "pick-prices" || table === "archive-extremes") {
    const series = table === "pick-prices" ? verifiedKtcArchive.picks : verifiedKtcArchive.players;
    const entries = Object.entries(series).filter(([key]) => !player || player === key);
    rows = entries.flatMap(([key, chart]): AuditRow[] => {
      const asset = { key, name: chart.name, ktc_id: chart.ktcId, format: verifiedKtcArchive.format, source: chart.url, precision: "date" };
      if (table === "archive-extremes") {
        const range = getVerifiedKtcRange(chart.rows);
        return range ? [{ ...asset, high: range.high[1], high_date: range.high[0], low: range.low[1], low_date: range.low[0], observations: range.count }] : [];
      }
      return chart.rows.map(([date, value]) => ({ ...asset, date, value }));
    });
  }
  if (!rows) return new Response("Unknown audit table", { status: 404 });
  const isLive = table === "rolling-last-15" || table === "opportunities" || isSnapshot;
  const label = isLive ? "rolling" : leagueAudit.version;
  return new Response(encodeAuditCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${label}-${table}.csv"`,
      "Cache-Control": isLive ? "no-store" : "public, max-age=86400, immutable" },
  });
}
