"use client";

import { useEffect, useRef, useState } from "react";
import { formatPercent, formatSigned } from "@/lib/format";
import { currentOutcomeGrade, type ReviewSide } from "@/lib/tradeReview";

const duration = 4500;
const dwell = .22;
function motionAllowed() {
  const setting = document.documentElement.dataset.motion;
  return setting === "full" || (setting !== "reduced" && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export default function TradeOutcomeReplay({ sides }: { sides: ReviewSide[] }) {
  const [perspective, setPerspective] = useState(sides[0]?.rosterId);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const autoplayed = useRef(false);
  const clock = useRef(0);
  const side = sides.find(item => item.rosterId === perspective);
  const then = side?.grades?.atTrade.balance;
  const now = side ? currentOutcomeGrade(side)?.balance : null;
  const canPlay = !!(then && now);
  useEffect(() => {
    const node = preview.current;
    if (!node || !canPlay || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < .6) {
        setPlaying(false);
      } else if (!autoplayed.current && motionAllowed()) {
        autoplayed.current = true;
        setPlaying(true);
      }
    }, { threshold: .6 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [canPlay]);

  useEffect(() => {
    if (!playing || !canPlay) return;
    let frame = 0;
    let previous = 0;
    const tick = (time: number) => {
      if (!motionAllowed() || document.hidden) {
        setPlaying(false);
        return;
      }
      if (previous) clock.current = Math.min(1, clock.current + (time - previous) / duration);
      previous = time;
      setProgress(clock.current);
      if (clock.current < 1) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, canPlay]);

  function seek(to: number) {
    setPlaying(false);
    autoplayed.current = true;
    clock.current = to;
    setProgress(to);
  }
  function replay() {
    seek(motionAllowed() ? 0 : 1);
    if (motionAllowed()) setPlaying(true);
  }
  const portion = Math.max(0, (progress - dwell) / (1 - dwell));
  const start = then?.edgePercent ?? 0;
  const finish = now?.edgePercent ?? 0;
  const percent = canPlay ? start + (finish - start) * portion : now?.edgePercent ?? then?.edgePercent ?? 0;
  const marker = Math.max(0, Math.min(100, 50 + percent / 2));

  return <div ref={preview} className="trade-outcome-replay rounded-lg border border-neutral-700 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-sm">Market edge replay</strong>
      {sides.length > 1 && <label className="flex items-center gap-2 text-xs">Perspective
        <select className="max-w-full rounded border border-neutral-700 bg-neutral-900 p-1.5" value={perspective} onChange={event => { seek(0); setPerspective(Number(event.target.value)); }}>
          {sides.map(item => <option key={item.rosterId} value={item.rosterId}>{item.name}</option>)}
        </select>
      </label>}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
      <button type="button" className="rounded border border-neutral-700 p-2 text-left" onClick={() => seek(0)} aria-pressed={progress === 0}>At trade <strong className="block">{then ? formatSigned(then.adjustedEdge) + " pts" : "Unrated"}</strong></button>
      <button type="button" className="rounded border border-neutral-700 p-2 text-right" onClick={() => seek(1)} aria-pressed={progress === 1}>Now <strong className="block">{now ? formatSigned(now.adjustedEdge) + " pts" : "Unrated"}</strong></button>
    </div>
    {canPlay && <>
      <div className="relative my-3 h-3 rounded bg-neutral-700" aria-hidden="true">
        <span className="absolute inset-y-0 left-1/2 w-px bg-neutral-400" />
        <span className={`absolute inset-y-0 rounded ${marker < 50 ? "bg-rose-400" : "bg-emerald-400"}`} style={{ left: Math.min(marker, 50) + "%", width: Math.abs(marker - 50) + "%" }} />
        <span className="absolute -top-0.5 h-4 w-2 -translate-x-1/2 rounded bg-white" style={{ left: marker + "%" }} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" className="min-h-9 rounded border border-neutral-700 px-2" onClick={replay}>Replay</button>
        <button type="button" className="min-h-9 rounded border border-neutral-700 px-2" onClick={() => {
          if (playing) setPlaying(false);
          else if (progress === 1) replay();
          else if (!motionAllowed()) seek(1);
          else { autoplayed.current = true; setPlaying(true); }
        }}>{playing ? "Pause" : "Play"}</button>
        <input className="min-w-24 flex-1 accent-emerald-500" type="range" min={0} max={100} value={Math.round(progress * 100)} aria-label="Trade replay timeline" onChange={event => seek(Number(event.target.value) / 100)} />
        <span className="min-w-14 text-right tabular-nums">{formatPercent(percent)}</span>
      </div>
      <p className="mt-1 text-xs text-neutral-400">The replay transitions between the two observed market edges.</p>
    </>}
  </div>;
}
