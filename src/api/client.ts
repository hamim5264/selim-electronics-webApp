// Fetch wrapper for the DevEngine API. Access tokens live only in memory; the refresh token is an
// httpOnly cookie the browser sends to /auth/refresh. A 401 triggers one refresh and one retry.
import type { ErrorBody, ErrorCode } from "@devengine/contracts/errors";
import { API_BASE } from "./config";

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
  get retryAfter(): number | undefined {
    const d = this.details as { retryAfter?: number } | undefined;
    return typeof d?.retryAfter === "number" ? d.retryAfter : undefined;
  }
}

type TokenState = { token: string | null; refreshing: Promise<boolean> | null; onSignedOut: (() => void) | null };
const tokens: Record<Audience, TokenState> = {
  shop: { token: null, refreshing: null, onSignedOut: null },
  platform: { token: null, refreshing: null, onSignedOut: null },
};

const REFRESH: Record<Audience, string> = { shop: "/auth/refresh", platform: "/platform/auth/refresh" };

export function setToken(aud: Audience, token: string | null) {
  tokens[aud].token = token;
}
export function onSignedOut(aud: Audience, fn: (() => void) | null) {
  tokens[aud].onSignedOut = fn;
}

async function raw(method: string, path: string, body: unknown, token: string | null): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "include",
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and that the API is running.");
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const json = text ? (JSON.parse(text) as unknown) : undefined;
  if (res.ok) return json as T;
  const err = (json as ErrorBody | undefined)?.error;
  throw new ApiError(res.status, err?.code ?? "internal", err?.message ?? `Request failed (${res.status}).`, err?.details);
}

/** Uses the refresh cookie to get a new access token. One refresh at a time per audience. */
export function refresh(aud: Audience): Promise<boolean> {
  const t = tokens[aud];
  t.refreshing ??= (async () => {
    try {
      let res = await raw("POST", REFRESH[aud], {}, null);
      if (res.status === 401) {
        // another tab may have rotated the cookie a moment ago ("raced"): its new cookie is ours too
        const body = (await res.clone().json().catch(() => null)) as ErrorBody | null;
        if ((body?.error.details as { reason?: string } | undefined)?.reason === "raced") res = await raw("POST", REFRESH[aud], {}, null);
      }
      if (!res.ok) {
        t.token = null;
        return false;
      }
      const data = (await res.json()) as { accessToken: string };
      t.token = data.accessToken;
      return true;
    } catch {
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
export async function api<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown, aud?: Audience): Promise<T> {
  let res = await raw(method, path, body, aud ? tokens[aud].token : null);
  if (res.status === 401 && aud) {
    if (await refresh(aud)) res = await raw(method, path, body, tokens[aud].token);
    else {
      tokens[aud].onSignedOut?.();
    }
  }
  return parse<T>(res);
}

/** Saves the access token from a sign-in response. */
export function remember<T extends { accessToken: string }>(aud: Audience, body: T): T {
  setToken(aud, body.accessToken);
  return body;
}
