import { getTradeReviewData } from "@/components/TransactionsView";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^(?:sleeper-\d+|[a-z0-9]+)$/i.test(id) || id.length > 70) return new Response(null, { status: 404 });
  const { trades } = await getTradeReviewData();
  const trade = trades.find(item => item.id === id);
  if (!trade) return new Response(null, { status: 404 });
  return Response.json(trade, { headers: { "Cache-Control": "public, max-age=60, s-maxage=120" } });
}
