"use client";
import {metricDefinition} from "@/lib/dashboardHelp";
import { useEffect, useRef, type ReactNode } from "react";

export default function MetricCard({
  label,
  value,
  detail,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: "neutral" | "positive" | "negative" | "warning";
}) {
  const explanation=metricDefinition(label);
  const valueRef = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  const comparable = typeof value === "string" || typeof value === "number" ? String(value) : null;
  useEffect(() => {
    if (previous.current !== null && comparable !== null && previous.current !== comparable && document.documentElement.dataset.motion !== "reduced" && (document.documentElement.dataset.motion === "full" || !matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      valueRef.current?.animate([{ backgroundColor: "var(--positive-badge)" }, { backgroundColor: "transparent" }], { duration: 650, easing: "ease-out" });
    }
    previous.current = comparable;
  }, [comparable]);
  const valueClass =
    tone === "positive"
      ? "text-emerald-300"
      : tone === "negative"
        ? "text-red-300"
        : tone === "warning"
          ? "text-amber-300"
          : "text-neutral-100";

  return (
    <div className="min-w-0 rounded-lg border border-neutral-800 bg-neutral-900 p-3 sm:p-4">
      <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-neutral-500">{label}{explanation ? <details className="mt-1 font-normal normal-case tracking-normal"><summary className="cursor-pointer text-[10px] text-emerald-400" aria-label={`Explain ${label}`}>What this means</summary><p className="mt-1 text-xs leading-5 text-neutral-400">{explanation}</p></details> : null}</div>
      <div ref={valueRef} className={`mt-1.5 truncate rounded text-xl font-semibold tabular-nums sm:text-2xl ${valueClass}`}>{value}</div>
      {detail ? <div className="mt-1 text-[10px] leading-4 text-neutral-500 sm:text-[11px]">{detail}</div> : null}
    </div>
  );
}
