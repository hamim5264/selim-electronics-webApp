// Fetch wrapper for the DevEngine API. Access tokens live only in memory; the refresh token is an
// httpOnly cookie the browser sends to /auth/refresh. A 401 triggers one refresh and one retry.
import type { ErrorBody, ErrorCode } from "@devengine/contracts/errors";
import { API_BASE } from "./config";
import { reached } from "./online";

export type Audience = "shop" | "platform";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode | "network", message: string, readonly details?: unknown) {
    super(message);
    this.name = "ApiError";
  }
  /** first field error, for showing under an input */
  fieldMessage(path: string): string | undefined {
    const list = Array.isArray(this.details) ? (this.details as { path?: string; message?: string }[]) : [];
    return list.find(d => d.path === path)?.message;
  }
  /** No answer from the server: the request may or may not have arrived. */
  get unreachable(): boolean {
    return this.code === "network";
  }
  get retryAfter(): number | undefined {
    const d = this.details as { retryAfter?: number } | undefined;
    return typeof d?.retryAfter === "number" ? d.retryAfter : undefined;
  }
}

type TokenState = { token: string | null; refreshing: Promise<boolean> | null; onSignedOut: (() => void) | null; refresher?: () => Promise<boolean> };
const tokens: Record<Audience, TokenState> = {
  shop: { token: null, refreshing: null, onSignedOut: null },
  platform: { token: null, refreshing: null, onSignedOut: null },
};

const REFRESH: Record<Audience, string> = { shop: "/auth/refresh", platform: "/platform/auth/refresh" };

export function setToken(aud: Audience, token: string | null) {
  tokens[aud].token = token;
}
export const currentToken = (aud: Audience) => tokens[aud].token;
export function onSignedOut(aud: Audience, fn: (() => void) | null) {
  tokens[aud].onSignedOut = fn;
}

/** Replaces the refresh cookie as the source of new tokens (support mode, a PIN at the till). Undefined: the cookie again. */
export function setRefresher(aud: Audience, fn: (() => Promise<boolean>) | undefined) {
  tokens[aud].refresher = fn;
}

/** Extra request headers: money and stock POSTs carry an idempotency key, edits the version they started from. */
export type ApiHeaders = { "idempotency-key"?: string; "if-match"?: string; "x-device-token"?: string; "x-database-key"?: string; /** only where a till replaces its own token (./till.ts) */ authorization?: string };

const TIMEOUT_MS = 30_000;
const unreachable = () => {
  reached(false);
  return new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
};
export const isUnreachable = (e: unknown): e is ApiError => e instanceof ApiError && e.unreachable;
/** The server is there but couldn't say (too busy, or an error of its own): nothing is known about who is signed in. */
export const isBusy = (e: unknown): e is ApiError => e instanceof ApiError && (e.status === 429 || e.status >= 500);

async function raw(method: string, path: string, body: unknown, token: string | null, headers?: ApiHeaders, timeoutMs = TIMEOUT_MS): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "include",
      headers: {
        // a picture goes as it is
        ...(body === undefined ? {} : { "content-type": body instanceof Blob ? body.type : "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw unreachable();
  }
  // a proxy in front of a server that is down answers with its own page, not with our JSON
  if (res.status >= 500 && !res.headers.get("content-type")?.includes("json")) throw unreachable();
  reached(true);
  return res;
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const json = text ? (JSON.parse(text) as unknown) : undefined;
  if (res.ok) return json as T;
  const err = (json as ErrorBody | undefined)?.error;
  throw new ApiError(res.status, err?.code ?? "internal", err?.message ?? `Request failed (${res.status}).`, err?.details);
}

/** Uses the refresh cookie to get a new access token. One refresh at a time per audience. False: signed out. Throws when the server is out of reach or can't say: nobody knows yet. */
export function refresh(aud: Audience): Promise<boolean> {
  const t = tokens[aud];
  t.refreshing ??= (async () => {
    try {
      if (t.refresher) return await t.refresher();
      let res = await raw("POST", REFRESH[aud], {}, null);
      if (res.status === 401) {
        // another tab may have rotated the cookie a moment ago ("raced"): its new cookie is ours too
        const body = (await res.clone().json().catch(() => null)) as ErrorBody | null;
        if ((body?.error.details as { reason?: string } | undefined)?.reason === "raced") res = await raw("POST", REFRESH[aud], {}, null);
      }
      if (res.status >= 500 || res.status === 429) throw new ApiError(res.status, res.status === 429 ? "rate_limited" : "internal", "Couldn't check your sign-in. Try again in a moment.");
      if (!res.ok) {
        t.token = null;
        return false;
      }
      const data = (await res.json()) as { accessToken: string };
      t.token = data.accessToken;
      return true;
    } catch (e) {
      if (e instanceof ApiError) throw e; // no answer about the sign-in itself
      return false;
    } finally {
      t.refreshing = null;
    }
  })();
  return t.refreshing;
}

/**
 * Calls the API. `aud` picks which signed-in identity to use (shop user or Super Admin);
 * omit it for public endpoints.
 */
export async function api<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown, aud?: Audience, headers?: ApiHeaders, timeoutMs?: number): Promise<T> {
  let res = await raw(method, path, body, aud ? tokens[aud].token : null, headers, timeoutMs);
  if (res.status === 401 && aud) {
    if (await refresh(aud)) res = await raw(method, path, body, tokens[aud].token, headers, timeoutMs);
    else {
      tokens[aud].onSignedOut?.();
    }
  }
  return parse<T>(res);
}

/** A private picture or file: it needs the sign-in, so an <img> can't load it by its address. */
export async function apiBlob(path: string, aud: Audience, post?: { body: unknown; headers?: ApiHeaders; timeoutMs?: number }, timeoutMs = post?.timeoutMs): Promise<Blob> {
  const get = () => raw(post ? "POST" : "GET", path, post?.body, tokens[aud].token, post?.headers, timeoutMs);
  let res = await get();
  if (res.status === 401 && (await refresh(aud))) res = await get();
  return res.ok ? res.blob() : parse<never>(res);
}

/** An answer that keeps coming (live updates). An <EventSource> can't send the sign-in, so it is read by hand. */
export async function apiStream(path: string, aud: Audience, signal: AbortSignal): Promise<Response> {
  const open = () => fetch(`${API_BASE}${path}`, { signal, credentials: "include", headers: { accept: "text/event-stream", ...(tokens[aud].token ? { authorization: `Bearer ${tokens[aud].token}` } : {}) } });
  let res = await open();
  if (res.status === 401 && (await refresh(aud))) res = await open();
  return res;
}

/** Saves the access token from a sign-in response. */
export function remember<T extends { accessToken: string }>(aud: Audience, body: T): T {
  setToken(aud, body.accessToken);
  return body;
}
