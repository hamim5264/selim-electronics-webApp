// Live updates of the open shop (GET /t/:slug/live, connected mode): the server says which order is new or changed, and
// whoever shows it reads it again. One connection per tab. A missed message does no harm: pages also refresh by themselves.
import { useEffect, useRef } from "react";
import type { LiveEvent } from "@devengine/contracts/orders";
import { apiStream } from "../../api/client";
import { isOnline, onOnlineChange } from "../../api/online";
import type { Tenant } from "../types";
import { shopConnected } from "./connected";

/** "resync": the connection is back after a gap, so anything may have changed. */
export type Live = LiveEvent | { type: "resync" };
const listeners = new Set<(e: Live) => void>();
const tell = (e: Live) => listeners.forEach(f => f(e));

/** Keep it running while the shop is open (the shell does). */
export function useLiveConnection(t: Tenant, on: boolean) {
  const slug = t.slug;
  useEffect(() => {
    if (!shopConnected || !on) return;
    const stop = new AbortController();
    let wake: (() => void) | null = null;
    const rest = (ms: number) => new Promise<void>(r => { const id = setTimeout(r, ms); wake = () => { clearTimeout(id); r(); }; });
    const off = onOnlineChange(() => { if (isOnline()) wake?.(); });
    void (async () => {
      for (let tries = 0, first = true; !stop.signal.aborted; ) {
        try {
          const res = await apiStream(`/t/${encodeURIComponent(slug)}/live`, "shop", stop.signal);
          if (res.status === 403 || res.status === 404) return;
          if (!res.ok || !res.body) throw new Error("no stream");
          if (!first) tell({ type: "resync" });
          first = false;
          tries = 0;
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          for (let text = ""; ; ) {
            const { value, done } = await reader.read();
            if (done) break;
            text += value;
            const parts = text.split("\n\n");
            text = parts.pop()!;
            for (const p of parts) if (p.startsWith("data: ")) tell(JSON.parse(p.slice(6)) as LiveEvent);
          }
        } catch { /* the connection broke: below */ }
        if (stop.signal.aborted) return;
        await rest(Math.min(60_000, 1_000 * 2 ** tries++) * (0.5 + Math.random() / 2));
      }
    })();
    return () => { stop.abort(); wake?.(); off(); };
  }, [slug, on]);
}

export function useLive(f: (e: Live) => void) {
  const now = useRef(f);
  now.current = f;
  useEffect(() => {
    const l = (e: Live) => now.current(e);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
}
