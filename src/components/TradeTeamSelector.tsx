"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";

export default function TradeTeamSelector({ id, teams, target }: {
  id: string;
  teams: { id: string; name: string }[];
  target?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    params.set("team", String(new FormData(event.currentTarget).get("team")));
    if (target) params.set("target", target);
    startTransition(() => router.push("/trade-finder?" + params.toString()));
  }
  return <form action="/trade-finder" onSubmit={submit} className="flex flex-wrap items-end gap-2 rounded-lg border border-neutral-800 bg-neutral-900 p-3">
    <label className="text-xs text-neutral-300">Analyze trades for
      <select name="team" defaultValue={id} className="mt-1 block min-h-11 min-w-56 rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-neutral-100">
        {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
    </label>
    {target && <input type="hidden" name="target" value={target}/>}
    <button type="submit" disabled={pending} className="min-h-11 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Loading team…" : "View team"}</button>
  </form>;
}
