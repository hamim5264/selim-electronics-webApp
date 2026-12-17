// One thing from the shop's own API for one screen: loaded when the screen opens, again when `key` changes.
import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./actions";

export type Remote<T> = { data: T | null; error: string; loading: boolean; reload: () => Promise<void>; set: (f: (now: T) => T) => void };

/** `key` null: nothing is asked for yet. What is on screen stays while it loads again. */
export function useRemote<T>(key: string | null, load: () => Promise<T>): Remote<T> {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string; loading: boolean }>({ key, data: null, error: "", loading: key !== null });
  const turn = useRef(0), latest = useRef(load);
  latest.current = load;
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    if (key === null) return setState({ key, data: null, error: "", loading: false });
    setState(s => ({ key, data: s.key === key ? s.data : null, error: "", loading: true }));
    try {
      const data = await latest.current();
      if (mine === turn.current) setState({ key, data, error: "", loading: false });
    } catch (e) {
      if (mine === turn.current) setState(s => ({ ...s, error: errorText(e), loading: false }));
    }
  }, [key]);
  useEffect(() => { void reload(); return () => { turn.current++; }; }, [reload]);
  const set = useCallback((f: (now: T) => T) => setState(s => (s.data === null ? s : { ...s, data: f(s.data) })), []);
  return { data: state.key === key ? state.data : null, error: state.error, loading: state.loading, reload, set };
}
