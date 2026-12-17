// A POST that changes money or stock carries a key. The same request keeps its key until the server has answered, so
// pressing the button again after a lost connection can't do it twice.
import { isUnreachable } from "../../api/client";
import type { Tenant } from "../types";
import { shopApi } from "./connected";

const keys = new Map<string, string>();
const noAnswer = (e: unknown) => isUnreachable(e) || (e instanceof Error && "status" in e && (e as { status: number }).status >= 500);

export async function postOnce<T>(t: Tenant, path: string, body: unknown, timeoutMs?: number): Promise<T> {
  const what = `${t.id} ${path} ${JSON.stringify(body)}`;
  const key = keys.get(what) ?? crypto.randomUUID();
  keys.set(what, key);
  try {
    const out = await shopApi<T>(t, "POST", path, body, { "idempotency-key": key }, timeoutMs);
    keys.delete(what);
    return out;
  } catch (e) {
    if (!noAnswer(e)) keys.delete(what);
    throw e;
  }
}
