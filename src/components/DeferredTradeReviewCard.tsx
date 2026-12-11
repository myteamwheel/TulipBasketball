"use client";

import { useEffect, useRef, useState } from "react";
import TradeReviewCard from "./TradeReviewCard";
import type { ReviewTrade } from "@/lib/tradeReview";

export default function DeferredTradeReviewCard({ id, initial }: { id: string; initial?: ReviewTrade }) {
  const [trade, setTrade] = useState(initial);
  const [requested, setRequested] = useState(false);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (trade || requested || !root.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) setRequested(true);
    }, { rootMargin: "360px 0px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [requested, trade]);
  useEffect(() => {
    if (!requested || trade) return;
    const controller = new AbortController();
    fetch("/api/trade-review/" + encodeURIComponent(id), { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Could not load trade");
        return response.json() as Promise<ReviewTrade>;
      })
      .then(setTrade)
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setRequested(false);
        }
      });
    return () => controller.abort();
  }, [id, requested, trade]);
  if (trade) return <TradeReviewCard trade={trade} sides={trade.sides} embedded />;
  return <div ref={failed ? null : root} className="flex min-h-24 items-center px-4">
    {requested ? <p role="status">Loading trade details…</p> : <button type="button" className="underline" onClick={() => { setFailed(false); setRequested(true); }}>{failed ? "Retry trade details" : "Load trade details"}</button>}
  </div>;
}
