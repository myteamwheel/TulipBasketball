"use client";

import { useState, type ReactNode } from "react";
import { ResearchTable } from "./ResearchShared";

export type ResearchCell = { value: string | number | null; label?: ReactNode };

export default function SortableResearchTable({ headers, rows, defaultColumn = 1, minWidth }: {
  headers: string[];
  rows: { id: string; cells: ResearchCell[] }[];
  defaultColumn?: number;
  minWidth?: number;
}) {
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const { column, descending } = sort ?? { column: defaultColumn, descending: true };
  const ordered = [...rows].sort((a, b) => {
    const first = a.cells[column].value;
    const second = b.cells[column].value;
    if (first === null || second === null) return first === second ? 0 : first === null ? 1 : -1;
    const order = typeof first === "number" && typeof second === "number"
      ? first - second
      : String(first).localeCompare(String(second));
    return (descending ? -order : order) || a.id.localeCompare(b.id);
  });
  return <ResearchTable headers={headers} minWidth={minWidth} sort={{
    column, descending, change: (next) => setSort({ column: next, descending: next !== column || !descending }),
  }}>
    {ordered.map(row => <tr key={row.id} className="border-t border-neutral-800">
      {row.cells.map(({ value, label }, index) => <td key={index} className="p-2 align-top">{label ?? value ?? "—"}</td>)}
    </tr>)}
  </ResearchTable>;
}
