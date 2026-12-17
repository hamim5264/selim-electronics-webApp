// This browser as a registered till (H3): staff take turns with their PIN instead of a password. The device token says
// which till it is; locking signs the full account out, so nobody becomes the owner by reloading the page.
// The access token a PIN gives stays in memory only.
import type { PinMemberView, PinSwitchResult } from "@devengine/contracts/access";
import { ApiError, api, currentToken, refresh, setRefresher, setToken } from "./client";

export type Till = { deviceId: string; name: string; token: string };
type Person = { memberId: string; pinAt: number };
/** After this long the PIN is asked again, as on the server. */
const PIN_HOURS = 12;
const RENEW_MS = 10 * 60_000;
const KEY = "devengine_till_";
const MODE = "devengine_till_locked"; // the shop whose PIN pad this browser shows instead of the password page
const PERSON = "devengine_till_person_";

const read = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};

export const tillOf = (slug: string): Till | null => read<Till>(KEY + slug);
export const saveTill = (slug: string, t: Till) => localStorage.setItem(KEY + slug, JSON.stringify(t));
export function forgetTill(slug: string) {
  localStorage.removeItem(KEY + slug);
  leaveTillMode();
}

/** The shop this browser is the till of right now: people sign in with a PIN. Null: normal sign-in. */
export const tillMode = (): string | null => {
  const slug = localStorage.getItem(MODE);
  return slug && tillOf(slug) ? slug : null;
};
export function leaveTillMode() {
  const slug = localStorage.getItem(MODE);
  if (slug) localStorage.removeItem(PERSON + slug);
  localStorage.removeItem(MODE);
  stopRenewing();
  setRefresher("shop", undefined);
}

const call = <T>(slug: string, method: "GET" | "POST", path: string, body?: unknown, authorization?: string) =>
  api<T>(method, `/t/${encodeURIComponent(slug)}/till/${path}`, body, undefined, { "x-device-token": tillOf(slug)?.token ?? "", ...(authorization ? { authorization } : {}) });

export const tillMembers = (slug: string) => call<PinMemberView[]>(slug, "GET", "members");

/** From now on tokens come from the PIN, not from the refresh cookie. */
export function enterTillMode(slug: string) {
  localStorage.setItem(MODE, slug);
  setRefresher("shop", async () => {
    const now = currentToken("shop");
    if (!now) return false;
    try {
      const r = await call<PinSwitchResult>(slug, "POST", "renew", {}, `Bearer ${now}`);
      setToken("shop", r.accessToken);
      return true;
    } catch (e) {
      if (e instanceof ApiError && (e.unreachable || e.status >= 500 || e.status === 429)) throw e;
      setToken("shop", null);
      return false;
    }
  });
}

let timer: ReturnType<typeof setInterval> | null = null;
function stopRenewing() {
  if (timer) clearInterval(timer);
  timer = null;
}

export async function unlockTill(slug: string, memberId: string, pin: string): Promise<void> {
  const r = await call<PinSwitchResult>(slug, "POST", "switch", { memberId, pin });
  enterTillMode(slug);
  setToken("shop", r.accessToken);
  localStorage.setItem(PERSON + slug, JSON.stringify({ memberId, pinAt: Date.now() } satisfies Person));
  stopRenewing();
  timer = setInterval(() => void refresh("shop").catch(() => undefined), RENEW_MS);
}

/** Back to the PIN pad. */
export function lockTill(slug: string) {
  stopRenewing();
  localStorage.removeItem(PERSON + slug);
  enterTillMode(slug);
  setToken("shop", null);
}

/** Who typed their PIN here last, while it still counts: after a reload without a connection they can go on selling. */
export function tillPerson(slug: string): Person | null {
  const p = read<Person>(PERSON + slug);
  return p && Date.now() - p.pinAt < PIN_HOURS * 3_600_000 ? p : null;
}
