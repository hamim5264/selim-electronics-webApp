// The server's whole audit log, page by page (API mode).
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditView } from "@devengine/contracts/platform";
import type { AuditPage } from "@devengine/contracts/shop-care";
import { api } from "../../api/client";
import type { AuditEntry } from "../../data/types";
import { platformSnapshot, readAudit } from "./platformState";

export type AuditFilter = { group?: string; actor?: string; tenantId?: string; from?: string; to?: string; q?: string };
/** An export stops here: a spreadsheet with more lines is of no use to anybody. */
export const EXPORT_MAX = 20_000;

const page = (f: AuditFilter, limit: number, cursor?: string | null): Promise<AuditPage> => {
  const q = new URLSearchParams({ limit: String(limit) });
  for (const [k, v] of Object.entries({ ...f, cursor })) if (v) q.set(k, v);
  return api<AuditPage>("GET", `/platform/audit?${q}`, undefined, "platform");
};
const read = (items: AuditView[]) => readAudit(items, platformSnapshot());

/** Every line that matches, oldest pages too, up to EXPORT_MAX. */
export async function allAudit(f: AuditFilter): Promise<AuditEntry[]> {
  const out: AuditView[] = [];
  let cursor: string | null = null;
  do {
    const p: AuditPage = await page(f, 500, cursor);
    out.push(...p.items);
    cursor = p.nextCursor;
  } while (cursor && out.length < EXPORT_MAX);
  return read(out);
}

/** The newest lines first; `more` adds the next page. A new filter starts over. */
export function useAuditLog(f: AuditFilter, limit = 50) {
  const key = JSON.stringify(f);
  const [state, setState] = useState<{ items: AuditEntry[]; next: string | null; total: number | null; error: string | null; loading: boolean }>({ items: [], next: null, total: null, error: null, loading: true });
  const turn = useRef(0);
  const load = useCallback((cursor?: string | null) => {
    const mine = ++turn.current;
    setState(s => ({ ...s, loading: true, error: null }));
    page(JSON.parse(key) as AuditFilter, limit, cursor).then(p => {
      if (mine !== turn.current) return;
      setState(s => ({ items: cursor ? [...s.items, ...read(p.items)] : read(p.items), next: p.nextCursor, total: p.total ?? s.total, error: null, loading: false }));
    }, (e: unknown) => {
      if (mine === turn.current) setState(s => ({ ...s, loading: false, error: e instanceof Error ? e.message : "Could not load the log." }));
    });
  }, [key, limit]);
  useEffect(() => load(), [load]);
  return { ...state, more: () => load(state.next), reload: () => load() };
}
