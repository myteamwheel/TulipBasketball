import { encodeAuditCsv } from "@/lib/leagueAssetAudit";
import { getSupplementalKtc, supplementalKtc } from "@/lib/supplementalKtc";

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const version = query.get("version");
  const id = query.get("player");
  if (version && version !== supplementalKtc.version) return new Response("Unknown archive version", { status: 404 });
  if (id && !/^\d{1,15}$/.test(id)) return new Response("Invalid Sleeper ID", { status: 400 });
  const series = id ? getSupplementalKtc(id) : null;
  if (id && !series) return new Response("No supplemental board history for this player", { status: 404 });
  const entries = id && series ? [[id, series] as const] : Object.entries(supplementalKtc.players);
  const rows = entries.flatMap(([sleeperId, item]) => item.rows.map(([date, value, source, captured]) => {
    const [url, label] = supplementalKtc.sources[source];
    return { sleeper_id: sleeperId, player: item.name, ktc_id: item.ktcId, date, value, format: supplementalKtc.format,
      precision: "board date", source: label, source_url: url, captured_at: captured };
  }));
  return new Response(encodeAuditCsv(rows), { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Cache-Control": "public, max-age=86400",
    "Content-Disposition": `attachment; filename="${supplementalKtc.version}${id ? `-sleeper-${id}` : ""}.csv"`,
  } });
}
