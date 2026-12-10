// The one data-access contract (docs/00-architecture.md §10).
// Phases A–G use mockSource. Phase H adds apiSource (fetch /api/v1) with the same shape,
// so switching is a one-line change in `dataSource` below.

import { ApiError, type ListQuery, type MockDb, type Page } from "./types";
import { mockStore } from "./mock/store";

export interface DataSource {
  list<T>(resource: string, query?: ListQuery): Promise<Page<T>>;
  get<T>(resource: string, id: string): Promise<T>;
  create<T>(resource: string, body: Partial<T>, opts?: { idempotencyKey?: string }): Promise<T>;
  update<T>(resource: string, id: string, patch: Partial<T>, version?: number): Promise<T>;
  action<R>(resource: string, id: string | null, action: string, body?: unknown): Promise<R>;
}

type Collection = keyof Pick<MockDb, "plans" | "planVersions" | "addons" | "tenants">;
const COLLECTIONS: Collection[] = ["plans", "planVersions", "addons", "tenants"];

function delay() {
  const [min, max] = mockStore.get().settings.latencyMs;
  return new Promise(r => setTimeout(r, min + Math.random() * Math.max(0, max - min)));
}

async function simulate() {
  await delay();
  if (Math.random() < mockStore.get().settings.errorRate) {
    throw new ApiError("network", "Simulated network error. Check your connection and try again.");
  }
}

function collection(resource: string): Collection {
  if (!COLLECTIONS.includes(resource as Collection)) throw new ApiError("not_found", `Unknown resource: ${resource}`);
  return resource as Collection;
}

const seen = new Map<string, unknown>(); // idempotency cache (per page load)

export const mockSource: DataSource = {
  async list<T>(resource: string, query: ListQuery = {}) {
    await simulate();
    let rows = mockStore.get()[collection(resource)] as unknown as Record<string, unknown>[];
    if (query.q) {
      const q = query.q.toLowerCase();
      rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(q));
    }
    for (const [k, v] of Object.entries(query.filter ?? {})) rows = rows.filter(r => String(r[k]) === v);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    return { data: rows.slice((page - 1) * limit, page * limit) as T[], page, limit, total: rows.length };
  },
  async get<T>(resource: string, id: string) {
    await simulate();
    const row = (mockStore.get()[collection(resource)] as { id: string }[]).find(r => r.id === id);
    if (!row) throw new ApiError("not_found", "Not found");
    return row as T;
  },
  async create<T>(resource: string, body: Partial<T>, opts?: { idempotencyKey?: string }) {
    if (opts?.idempotencyKey && seen.has(opts.idempotencyKey)) return seen.get(opts.idempotencyKey) as T;
    await simulate();
    const col = collection(resource);
    const row = { id: `${col}_${crypto.randomUUID().slice(0, 8)}`, ...body } as T;
    mockStore.update(prev => ({ ...prev, [col]: [...(prev[col] as unknown[]), row] }));
    if (opts?.idempotencyKey) seen.set(opts.idempotencyKey, row);
    return row;
  },
  async update<T>(resource: string, id: string, patch: Partial<T>) {
    await simulate();
    const col = collection(resource);
    let next: T | undefined;
    mockStore.update(prev => ({
      ...prev,
      [col]: (prev[col] as { id: string }[]).map(r => (r.id === id ? (next = { ...r, ...patch } as T) : r)),
    }));
    if (!next) throw new ApiError("not_found", "Not found");
    return next;
  },
  async action<R>(resource: string, id: string | null, action: string) {
    await simulate();
    throw new ApiError("not_found", `Action ${resource}/${id ?? ""}/${action} is not implemented in the mock yet`);
  },
};

export const dataSource: DataSource = mockSource;
