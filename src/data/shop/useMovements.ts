// Stock movements for a screen. In this browser they are in the shop db; in connected mode the server
// sends them a page at a time, newest first.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MovementPage } from "@devengine/contracts/stock";
import { errorText } from "./actions";
import { shopApi, shopConnected } from "./connected";
import { useShop, useShopTenant } from "./store";
import type { MovementReason, StockMovement } from "./types";

export type MovementFilter = { productId?: string; /** also its variants */ withVariants?: boolean; branchId?: string; reason?: MovementReason };
export type Movements = { rows: StockMovement[]; loading: boolean; error: string; more: (() => void) | null };

const LOCAL_LIMIT = 400;

function useLocalMovements(f: MovementFilter | null): Movements {
  const movements = useShop(d => d.movements);
  const products = useShop(d => d.products);
  const { productId, withVariants, branchId, reason } = f ?? {};
  const rows = useMemo(() => {
    if (!f) return [];
    const ids = productId ? new Set([productId, ...(withVariants ? products.filter(p => p.parentId === productId).map(p => p.id) : [])]) : null;
    const hits = movements.filter(m => (!ids || ids.has(m.productId)) && (!branchId || m.branchId === branchId) && (!reason || m.reason === reason)).sort((a, b) => b.at.localeCompare(a.at));
    return productId ? hits : hits.slice(0, LOCAL_LIMIT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movements, products, !f, productId, withVariants, branchId, reason]);
  return { rows, loading: false, error: "", more: null };
}

function useServerMovements(f: MovementFilter | null): Movements {
  const t = useShopTenant();
  const levels = useShop(d => d.levels); // stock changed → the list is out of date
  const [state, setState] = useState<{ rows: StockMovement[]; next: string | null; loading: boolean; error: string }>({ rows: [], next: null, loading: true, error: "" });
  const turn = useRef(0);
  const path = f && `/stock/movements?${new URLSearchParams({
    limit: "50", ...(f.productId ? { productId: f.productId, withVariants: String(!!f.withVariants) } : {}), ...(f.branchId ? { branchId: f.branchId } : {}), ...(f.reason ? { reason: f.reason } : {}),
  })}`;
  const tenant = useRef(t);
  tenant.current = t;
  const get = useCallback(async (cursor: string | null) => {
    if (!path) return;
    const mine = ++turn.current;
    setState(s => ({ ...s, loading: true, error: "" }));
    try {
      const page = await shopApi<MovementPage>(tenant.current, "GET", `${path}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      if (mine !== turn.current) return;
      const rows = page.items.map(m => ({ ...m, unitCost: m.unitCost ?? 0 }));
      setState(s => ({ rows: cursor ? [...s.rows, ...rows] : rows, next: page.nextCursor, loading: false, error: "" }));
    } catch (e) {
      if (mine === turn.current) setState(s => ({ ...s, loading: false, error: errorText(e) }));
    }
  }, [path]);
  useEffect(() => { void get(null); return () => { turn.current++; }; }, [get, levels]);
  const next = state.next;
  return { rows: state.rows, loading: state.loading, error: state.error, more: next && !state.loading ? () => void get(next) : null };
}

/** Pass null to load nothing (a closed tab). */
export const useMovements: (f: MovementFilter | null) => Movements = shopConnected ? useServerMovements : useLocalMovements; // the flag is fixed per build
