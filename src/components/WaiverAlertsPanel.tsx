"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { formatDateTimeEastern, formatPoints } from "@/lib/format";
import { DEFAULT_WAIVER_ALERT_KTC, WAIVER_DROP_WINDOW_DAYS, type WaiverAlertFeed } from "@/lib/waiverAlerts";

const storageKey = "dynasty-waiver-alert-ktc";

export default function WaiverAlertsPanel() {
  const [threshold, setThreshold] = useState(DEFAULT_WAIVER_ALERT_KTC);
  const [input, setInput] = useState(String(DEFAULT_WAIVER_ALERT_KTC));
  const [feed, setFeed] = useState<WaiverAlertFeed>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [desktop, setDesktop] = useState<"off" | "on" | "denied" | "unavailable">("off");

  useEffect(() => {
    const init = window.setTimeout(() => {
      try {
        const saved = Number(localStorage.getItem(storageKey));
        if (Number.isInteger(saved) && saved >= 1 && saved <= 10_000) {
          setThreshold(saved);
          setInput(String(saved));
        }
        if (!("Notification" in window)) setDesktop("unavailable");
        else if (Notification.permission === "denied") setDesktop("denied");
        else if (Notification.permission === "granted" && localStorage.getItem(storageKey + "-desktop") === "on") setDesktop("on");
      } catch { /* The threshold remains usable when browser storage is blocked. */ }
    }, 0);
    return () => window.clearTimeout(init);
  }, []);

  useEffect(() => {
    let pending: AbortController | undefined;
    const refresh = () => {
      if ((document.hidden && desktop !== "on") || pending) return;
      const controller = new AbortController();
      pending = controller;
      fetch("/api/waiver-alerts", { signal: controller.signal })
        .then(response => {
          if (!response.ok) throw new Error("Waiver check unavailable");
          return response.json() as Promise<WaiverAlertFeed>;
        })
        .then(data => { setFeed(data); setFailed(false); })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); })
        .finally(() => { pending = undefined; });
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload, desktop]);

  useEffect(() => {
    if (!feed || failed || desktop !== "on" || Notification.permission !== "granted") return;
    const notifiedKey = storageKey + "-seen-" + feed.leagueId;
    try {
      const stored = JSON.parse(localStorage.getItem(notifiedKey) ?? "[]");
      const seen = new Set<string>(Array.isArray(stored) ? stored : []);
      const fresh = feed.alerts.filter(alert => alert.rosterId !== feed.primaryRosterId && alert.value >= threshold && !seen.has(alert.id));
      if (!fresh.length) return;
      const first = fresh[0];
      new Notification(fresh.length === 1 ? `${first.name} was dropped` : `${fresh.length} Dynasty Boys waiver alerts`, {
        body: `${first.name} · ${formatPoints(first.value)} KTC${first.status && first.status !== "Active" ? " · " + first.status : ""}. Check Sleeper for waiver timing.`,
        tag: "dynasty-waiver-alert-" + first.id,
      });
      localStorage.setItem(notifiedKey, JSON.stringify([...seen, ...fresh.map(alert => alert.id)].slice(-300)));
    } catch { /* Some browsers require a service worker for desktop notifications. The alert remains visible here. */ }
  }, [feed, threshold, desktop, failed]);

  function saveThreshold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(input);
    if (!Number.isInteger(value) || value < 1 || value > 10_000) return;
    setThreshold(value);
    try { localStorage.setItem(storageKey, String(value)); } catch { /* Retain the setting for this visit. */ }
  }

  async function toggleDesktop() {
    if (desktop === "on") {
      setDesktop("off");
      try { localStorage.removeItem(storageKey + "-desktop"); } catch { /* Disable for this visit. */ }
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        setDesktop("on");
        localStorage.setItem(storageKey + "-desktop", "on");
      } else if (permission === "denied") {
        setDesktop("denied");
      }
    } catch { setDesktop("unavailable"); }
  }

  const matches = feed?.alerts.filter(alert => alert.value >= threshold) ?? [];
  return <section aria-labelledby="dynasty-waiver-alerts" className="rounded-lg border border-neutral-800 bg-neutral-900 p-3 sm:p-4">
    <h2 id="dynasty-waiver-alerts" className="text-lg font-semibold">Dynasty waiver alerts</h2>
    <p className="mt-1 max-w-3xl text-sm text-neutral-400">Players dropped in the last {WAIVER_DROP_WINDOW_DAYS} days who are still unrostered in Sleeper. IR status and weekly projections do not affect eligibility.</p>
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <form onSubmit={saveThreshold} className="flex items-end gap-2">
        <label className="text-xs text-neutral-300">Minimum KTC
          <input type="number" required min={1} max={10000} step={1} value={input} onChange={event => setInput(event.target.value)}
            className="mt-1 block min-h-11 w-28 rounded border border-neutral-700 bg-neutral-950 px-2 text-sm" />
        </label>
        <button type="submit" className="min-h-11 rounded border border-neutral-700 px-3 text-sm">Save threshold</button>
      </form>
      {(desktop === "off" || desktop === "on") &&
        <button type="button" aria-pressed={desktop === "on"} onClick={toggleDesktop} className="min-h-11 rounded border border-neutral-700 px-3 text-sm">
          {desktop === "on" ? "Disable desktop alerts" : "Enable desktop alerts"}
        </button>}
    </div>
    <p className="mt-2 text-xs text-neutral-400">{desktop === "denied" ? "Your browser has blocked desktop alerts. The list below still updates." : "This page checks for drops every minute while visible. With desktop alerts enabled, it also checks in the background while the page is open."}</p>
    <div className="mt-3" aria-live="polite">
      {failed ? <p className="text-sm text-amber-300">The latest waiver check failed. <button type="button" className="underline" onClick={() => setReload(count => count + 1)}>Retry</button></p>
        : !feed ? <p className="text-sm text-neutral-400">Checking recent drops…</p>
          : !matches.length ? <p className="text-sm text-neutral-300">No verified available drops at {formatPoints(threshold)} KTC or higher.</p> : null}
    </div>
    {matches.length > 0 && <ul className="mt-3 divide-y divide-neutral-800 rounded border border-neutral-800">
      {matches.map(alert => <li key={alert.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
        <div><Link href={`/players/${alert.playerId}`} className="font-semibold text-emerald-300 hover:underline">{alert.name}</Link>
          <span className="ml-2 text-xs text-neutral-400">{alert.position}{alert.status && alert.status !== "Active" ? " · " + alert.status : ""}</span>
          <p className="text-xs text-neutral-400">Dropped by {alert.droppedBy} · {formatDateTimeEastern(alert.droppedAt)}</p>
        </div>
        <strong className="tabular-nums">{formatPoints(alert.value)} KTC</strong>
      </li>)}
    </ul>}
    {feed && <p className="mt-3 text-xs text-neutral-400">
      Checked {formatDateTimeEastern(feed.checkedAt)}. {feed.unpricedCount > 0 ? `${feed.unpricedCount} recent unrostered drops lack a fresh quote. ` : ""}
      <a className="text-emerald-300 underline" href={`https://sleeper.com/leagues/${feed.leagueId}`} target="_blank" rel="noreferrer">Check waiver timing in Sleeper</a>.
    </p>}
  </section>;
}
