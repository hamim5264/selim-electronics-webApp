// Screen-facing data hooks. Every screen must render loading, empty and error states.

import { useCallback, useEffect, useRef, useState } from "react";
import { dataSource } from "./source";
import { ApiError, type ListQuery, type Page } from "./types";
import { mockStore } from "./mock/store";

type State<T> = { data: T | undefined; loading: boolean; error: ApiError | null };

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError("server", e instanceof Error ? e.message : "Something went wrong");
}

function useLoader<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<State<T>>({ data: undefined, loading: true, error: null });
  const tick = useRef(0);
  const run = useCallback(() => {
    const id = ++tick.current;
    setState(s => ({ ...s, loading: true, error: null }));
    load().then(
      data => id === tick.current && setState({ data, loading: false, error: null }),
      e => id === tick.current && setState(s => ({ ...s, loading: false, error: toApiError(e) })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    run();
    return mockStore.subscribe(run); // refresh when demo data changes
  }, [run]);
  return { ...state, refresh: run };
}

export function useList<T>(resource: string, query: ListQuery = {}) {
  const key = JSON.stringify(query);
  return useLoader<Page<T>>(() => dataSource.list<T>(resource, query), [resource, key]);
}

export function useRecord<T>(resource: string, id: string | null) {
  return useLoader<T | null>(() => (id ? dataSource.get<T>(resource, id) : Promise.resolve(null)), [resource, id]);
}

export function useMutation<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const mutate = useCallback(
    async (...args: A) => {
      setPending(true);
      setError(null);
      try {
        return await fn(...args);
      } catch (e) {
        const err = toApiError(e);
        setError(err);
        throw err;
      } finally {
        setPending(false);
      }
    },
    [fn],
  );
  return { mutate, pending, error };
}
