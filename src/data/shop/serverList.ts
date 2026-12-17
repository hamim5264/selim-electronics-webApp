// Lists and records that live on the server only (connected mode): loaded when a screen opens, a page at a time.
import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./actions";
import { shopApi } from "./connected";
import { useShopTenant } from "./store";

type Page<T> = { items: T[]; nextCursor: string | null };
export type ServerList<P extends Page<unknown>> = {
  /** undefined until the first answer */ rows: P["items"] | undefined; /** the first page: totals and counts come with it */ first: P | null;
  loading: boolean; error: string; more: (() => void) | null; reload: () => void;
};

/** "/kisti" + { tab: "late", q: "" } → "/kisti?tab=late" */
export function withQuery(path: string, q: Record<string, string | number | boolean | undefined | null>): string {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false).map(([k, v]) => [k, String(v)])).toString();
  return s ? `${path}?${s}` : path;
}
/** The text once the person stops typing. */
export function useTyped(text: string, ms = 250): string {
  const [typed, setTyped] = useState(text);
  useEffect(() => { const id = setTimeout(() => setTyped(text), ms); return () => clearTimeout(id); }, [text, ms]);
  return typed.trim();
}

/** `path` null: nothing to load. */
export function useServerList<P extends Page<unknown>>(path: string | null): ServerList<P> {
  const t = useShopTenant(), tenant = useRef(t), turn = useRef(0);
  tenant.current = t;
  const [s, setS] = useState<{ path: string | null; rows?: P["items"]; first: P | null; next: string | null; loading: boolean; error: string }>({ path, first: null, next: null, loading: !!path, error: "" });
  const get = useCallback(async (cursor: string | null) => {
    if (!path) return;
    const mine = ++turn.current;
    setS(x => ({ ...(x.path === path ? x : { path, first: null, next: null }), loading: true, error: "" }));
    try {
      const page = await shopApi<P>(tenant.current, "GET", cursor ? `${path}${path.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor)}` : path);
      if (mine === turn.current) setS(x => ({ path, rows: cursor ? [...(x.rows ?? []), ...page.items] : page.items, first: cursor ? x.first : page, next: page.nextCursor, loading: false, error: "" }));
    } catch (e) {
      if (mine === turn.current) setS(x => ({ ...x, loading: false, error: errorText(e) }));
    }
  }, [path]);
  useEffect(() => { void get(null); return () => { turn.current++; }; }, [get]);
  const now = s.path === path, next = now ? s.next : null;
  return { rows: now ? s.rows : undefined, first: now ? s.first : null, loading: !!path && (!now || s.loading), error: now ? s.error : "", more: next && !s.loading ? () => void get(next) : null, reload: () => void get(null) };
}

/** One record. `show` puts in what a save gave back. */
export function useServerRecord<T>(path: string | null): { data: T | null; loading: boolean; error: string; reload: () => void; show: (v: T) => void } {
  const t = useShopTenant(), tenant = useRef(t), turn = useRef(0);
  tenant.current = t;
  const [s, setS] = useState<{ path: string | null; data: T | null; loading: boolean; error: string }>({ path, data: null, loading: !!path, error: "" });
  const get = useCallback(async () => {
    if (!path) return;
    const mine = ++turn.current;
    setS(x => ({ path, data: x.path === path ? x.data : null, loading: true, error: "" }));
    try {
      const data = await shopApi<T>(tenant.current, "GET", path);
      if (mine === turn.current) setS({ path, data, loading: false, error: "" });
    } catch (e) {
      if (mine === turn.current) setS(x => ({ ...x, loading: false, error: errorText(e) }));
    }
  }, [path]);
  useEffect(() => { void get(); return () => { turn.current++; }; }, [get]);
  const now = s.path === path;
  // what a save answered is newer than a page that is still on its way
  const show = (data: T) => { turn.current++; setS({ path, data, loading: false, error: "" }); };
  return { data: now ? s.data : null, loading: !!path && (!now || s.loading), error: now ? s.error : "", reload: () => void get(), show };
}
