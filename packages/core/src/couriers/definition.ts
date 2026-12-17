// A courier as data (docs/phase-H §11.4): how to sign in, book, track and read webhooks, written down as a document
// instead of as code. Super Admin adds a courier by filling one in; one engine (here and in the backend) runs all of
// them. Nothing in a definition is executed: templates only place values. Pure: no I/O.
import { SHIPMENT_STATUSES, type ShipmentStatus } from "../orders.ts";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** One request. Strings may hold {{…}} templates; a body field whose template has no value is left out. */
export type CourierCall = {
  method: (typeof HTTP_METHODS)[number];
  /** added to the address: "/orders/{{consignmentId}}". A full https address is used as it is. */ path: string;
  headers?: Record<string, string>;
  /** "json" unless said otherwise */ type?: "json" | "form";
  body?: Json;
};
/** What a shop types in to connect. `secret` ones are never shown again. */
export type CourierField = { key: string; label: string; labelBn?: string; secret?: boolean; optional?: boolean; help?: string; /** filled in from the courier's own list of pickup stores */ store?: boolean };
/** What to do with one of the courier's status words. "check": somebody should look (part delivered, on hold). */
export const STATUS_ACTIONS = [...SHIPMENT_STATUSES, "check", "ignore"] as const;
export type StatusAction = ShipmentStatus | "check" | "ignore";

export type CourierDefinition = {
  key: string; name: string; nameBn: string; /** for shops: where to find the keys */ help?: string; helpBn?: string; website?: string;
  /** false: booked outside DevEngine, the tracking number is typed in */ api: boolean;
  baseUrl?: { live: string; sandbox?: string };
  fields: CourierField[];
  /** sent with every request */ headers?: Record<string, string>;
  /** for couriers that swap the keys for a token: {{token}} everywhere else */
  login?: CourierCall & { tokenPath: string; /** seconds */ expiresPath?: string; ttl?: number };
  /** a harmless request that only works with good keys */ test?: CourierCall;
  stores?: CourierCall & { listPath: string; idPath: string; namePath: string };
  /** the courier's own areas, from big to small: {{area.city}}, then {{area.zone}} … */
  areas?: (CourierCall & { key: string; label: string; labelBn?: string; listPath: string; idPath: string; namePath: string; optional?: boolean; /** our district or upazila has the same name */ match?: "district" | "upazila" })[];
  book?: CourierCall & { consignmentPath: string; trackingPath?: string; feePath?: string };
  cancel?: CourierCall;
  status?: CourierCall & { statusPath: string; feePath?: string; collectedPath?: string };
  /** how many parcels to {{phone}} it delivered and how many came back, over all its shops */ history?: CourierCall & { deliveredPath: string; /** one of the two */ returnedPath?: string; totalPath?: string };
  /** where the courier's own words for an error are */ errorPaths?: string[];
  /** the courier's status words (any case) → what they mean */ statuses: Record<string, StatusAction>;
  webhook?: {
    /** bearer: "Authorization: Bearer <secret>" · header: a header holding the secret · hmac: a header holding HMAC-SHA256 of the body · url: only the secret address */
    auth: { kind: "bearer" | "header" | "hmac" | "url"; header?: string; encoding?: "hex" | "base64" };
    consignmentPath: string; statusPath: string; notePath?: string; timePath?: string; feePath?: string; collectedPath?: string; /** unique per event, when the courier sends one */ idPath?: string;
    /** what the courier wants to hear back */ reply?: { status?: number; headers?: Record<string, string>; body?: Json };
  };
  /** {{trackingCode}}, {{consignmentId}} and {{phone}} (the customer's number) */ trackingUrl?: string;
  /** extra column names in its payout statement */ payout?: { consignmentId?: string[]; collected?: string[]; deliveryFee?: string[]; codFee?: string[]; returnFee?: string[] };
};

/** Everything a template can use. */
export type CourierVars = {
  fields: Record<string, string>; token?: string; consignmentId?: string; trackingCode?: string; phone?: string; /** the chosen ids, and their names as city_name, zone_name … */ area?: Record<string, string>;
  order?: {
    number: string; name: string; phone: string; address: string; district: string; upazila: string; division: string; /** paisa */ cod: number; total: number; weightKg: number;
    quantity: number; items: string; note: string; /** business name */ shop: string; shopPhone: string; shopAddress: string;
  };
};

// ── templates ───────────────────────────────────────────────────────────────────
type Value = string | number | boolean | undefined;
const toNumber = (v: Value) => (v === undefined || v === "" ? undefined : Number(v));
/** base64 of UTF-8 text, without Buffer or btoa quirks. */
function base64(s: string): string {
  const bytes = [...new TextEncoder().encode(s)];
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63] + (i + 1 < bytes.length ? abc[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? abc[n & 63] : "=");
  }
  return out;
}
/** What can follow a value: {{order.cod | taka}}, {{order.note | max:480}}. */
export const FILTERS: Record<string, { help: string; run: (v: Value, arg: string | undefined, look: (path: string) => Value) => Value }> = {
  taka: { help: "paisa → taka", run: (v) => { const n = toNumber(v); return n === undefined ? undefined : n / 100; } },
  wholetaka: { help: "paisa → whole taka", run: (v) => { const n = toNumber(v); return n === undefined ? undefined : Math.round(n / 100); } },
  grams: { help: "kg → grams", run: (v) => { const n = toNumber(v); return n === undefined ? undefined : Math.round(n * 1000); } },
  number: { help: "as a number", run: (v) => toNumber(v) },
  int: { help: "as a whole number", run: (v) => { const n = toNumber(v); return n === undefined ? undefined : Math.round(n); } },
  text: { help: "as text", run: (v) => (v === undefined ? undefined : String(v)) },
  max: { help: "at most this many characters: max:100", run: (v, n) => (v === undefined ? undefined : [...String(v)].slice(0, Number(n) || 0).join("")) },
  min: { help: "at least this number: min:0.5", run: (v, n) => { const x = toNumber(v); return x === undefined ? undefined : Math.max(x, Number(n) || 0); } },
  default: { help: "used when empty: default:Home", run: (v, d) => (v === undefined || v === "" ? d ?? "" : v) },
  upper: { help: "CAPITALS", run: (v) => (v === undefined ? undefined : String(v).toUpperCase()) },
  phone88: { help: "01… → 8801…", run: (v) => (v === undefined ? undefined : `88${v}`) },
  phoneplus: { help: "01… → +8801…", run: (v) => (v === undefined ? undefined : `+88${v}`) },
  basic: { help: "username and password for Basic auth: {{fields.user | basic:fields.password}}", run: (v, p, look) => (v === undefined ? undefined : base64(`${v}:${p ? look(p) ?? "" : ""}`)) },
};
const SLOT = /\{\{([^{}]*)\}\}/g;
type Slot = { path: string; filters: { name: string; arg?: string }[] };
const parseSlot = (inner: string): Slot => {
  const [path, ...fs] = inner.split("|").map((x) => x.trim());
  return { path, filters: fs.map((f) => { const i = f.indexOf(":"); return i < 0 ? { name: f } : { name: f.slice(0, i).trim(), arg: f.slice(i + 1).trim() }; }) };
};
function lookup(vars: CourierVars, path: string): Value {
  let cur: unknown = vars;
  for (const k of path.split(".")) {
    if (cur === null || typeof cur !== "object" || !Object.prototype.hasOwnProperty.call(cur, k)) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "string" || typeof cur === "number" || typeof cur === "boolean" ? cur : undefined;
}
const valueOf = (slot: Slot, vars: CourierVars): Value => slot.filters.reduce<Value>((v, f) => (FILTERS[f.name] ? FILTERS[f.name].run(v, f.arg, (p) => lookup(vars, p)) : v), lookup(vars, slot.path));

/** A string that is only one template keeps its type (numbers stay numbers); anything else becomes text. */
function fill(s: string, vars: CourierVars, wrap: (v: string) => string = (v) => v): Value {
  const whole = s.match(/^\s*\{\{([^{}]*)\}\}\s*$/);
  if (whole) { const v = valueOf(parseSlot(whole[1]), vars); return v === undefined || typeof v !== "string" ? v : wrap(v); }
  return s.replace(SLOT, (_, inner: string) => wrap(String(valueOf(parseSlot(inner), vars) ?? "")));
}
function fillJson(j: Json, vars: CourierVars): Json | undefined {
  if (typeof j === "string") { const v = fill(j, vars); return v === undefined || (typeof v === "number" && !Number.isFinite(v)) ? undefined : v; }
  if (Array.isArray(j)) return j.map((x) => fillJson(x, vars)).filter((x): x is Json => x !== undefined);
  if (j && typeof j === "object") {
    const out: { [key: string]: Json } = {};
    for (const [k, v] of Object.entries(j)) { const x = fillJson(v, vars); if (x !== undefined) out[k] = x; }
    return out;
  }
  return j;
}

export type CourierRequest = { method: string; url: string; headers: Record<string, string>; body?: string };
export const baseOf = (d: CourierDefinition, sandbox: boolean) => (sandbox ? d.baseUrl?.sandbox : d.baseUrl?.live) ?? d.baseUrl?.live ?? "";
/** The request as it goes over the wire. Values put in the address are escaped, so they can't change where it goes. */
export function buildRequest(d: CourierDefinition, call: CourierCall, vars: CourierVars, sandbox: boolean, isLogin = false): CourierRequest {
  const path = String(fill(call.path, vars, encodeURIComponent) ?? "");
  const url = /^https?:\/\//i.test(call.path) ? path : `${baseOf(d, sandbox).replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  // Signing in has no token yet: headers that need one are left out.
  for (const [k, v] of Object.entries({ ...d.headers, ...call.headers })) {
    if (isLogin && /\{\{\s*token\b/.test(v)) continue;
    const x = fill(v, vars);
    if (x !== undefined && x !== "") headers[k] = String(x).replace(/[\r\n]+/g, " ");
  }
  const body = call.body === undefined || call.method === "GET" ? undefined : fillJson(call.body, vars);
  if (body === undefined) return { method: call.method, url, headers };
  if (call.type === "form") {
    const form = new URLSearchParams();
    if (body && typeof body === "object" && !Array.isArray(body)) for (const [k, v] of Object.entries(body)) form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    return { method: call.method, url, headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() };
  }
  return { method: call.method, url, headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

// ── answers ─────────────────────────────────────────────────────────────────────
/** "data.consignment_id", "data.0.name"; several, separated by commas, are tried in order. Empty = the whole answer. */
export function readPath(json: unknown, paths: string | undefined): unknown {
  if (paths === undefined) return undefined;
  for (const path of paths.split(",").map((p) => p.trim())) {
    let cur: unknown = json;
    for (const k of path ? path.split(".") : []) cur = cur !== null && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, k) ? (cur as Record<string, unknown>)[k] : undefined;
    if (cur !== undefined && cur !== null && cur !== "") return cur;
  }
  return undefined;
}
export const readText = (json: unknown, path: string | undefined): string | undefined => {
  const v = readPath(json, path);
  return typeof v === "string" ? v.trim() || undefined : typeof v === "number" || typeof v === "boolean" ? String(v) : undefined;
};
/** Couriers write money in taka, as a number or as text. */
export const readTaka = (json: unknown, path: string | undefined): number | undefined => {
  const n = Number((readText(json, path) ?? "x").replace(/[,৳\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
};
export type CourierOption = { id: string; name: string };
export function readList(json: unknown, at: { listPath: string; idPath: string; namePath: string }): CourierOption[] {
  const list = readPath(json, at.listPath);
  const rows = Array.isArray(list) ? list : list && typeof list === "object" ? Object.values(list) : [];
  return rows.flatMap((r) => { const id = readText(r, at.idPath), name = readText(r, at.namePath); return id && name ? [{ id, name }] : []; });
}
/** Seconds or milliseconds since 1970, ISO, or "2026-12-11 14:05:00" (Dhaka time, as couriers here send it). */
export function readTime(json: unknown, path: string | undefined): Date | undefined {
  const v = readText(json, path);
  if (!v) return undefined;
  const t = /^\d{9,10}$/.test(v) ? Number(v) * 1000 : /^\d{12,13}$/.test(v) ? Number(v) : Date.parse(/(z|[+-]\d{2}:?\d{2})$/i.test(v) ? v : `${v.replace(" ", "T")}${/\d:\d/.test(v) ? "" : "T00:00:00"}+06:00`);
  return Number.isFinite(t) ? new Date(t) : undefined;
}
const flat = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === "object" ? Object.values(v).flatMap(flat) : []);
/** What the courier says went wrong, short enough to show. */
export function readError(d: Pick<CourierDefinition, "errorPaths">, json: unknown): string | undefined {
  const found = [...(d.errorPaths ?? []), "errors", "message", "error"].flatMap((p) => flat(readPath(json, p)));
  const text = [...new Set(found.map((x) => x.trim()).filter(Boolean))].slice(0, 3).join(" · ");
  return text ? text.slice(0, 300) : undefined;
}
/** A phone number's parcels at this courier; null when the answer doesn't say. Without a count of returns: all minus delivered. */
export function readHistory(at: { deliveredPath: string; returnedPath?: string; totalPath?: string }, json: unknown): { delivered: number; returned: number } | null {
  const n = (path: string | undefined) => { const t = readText(json, path); return t !== undefined && /^\d{1,7}(\.0+)?$/.test(t) ? Math.floor(Number(t)) : null; };
  const delivered = n(at.deliveredPath), returned = n(at.returnedPath), total = n(at.totalPath);
  if (delivered === null) return null;
  return returned !== null ? { delivered, returned } : total !== null ? { delivered, returned: Math.max(0, total - delivered) } : null;
}
const wordKey = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, "_");
/** What one of the courier's status words means, or null when the definition doesn't know it. */
export function statusAction(d: Pick<CourierDefinition, "statuses">, word: string): StatusAction | null {
  const k = wordKey(word);
  const hit = Object.entries(d.statuses).find(([w]) => wordKey(w) === k);
  return hit ? hit[1] : null;
}
export type CourierReport = { consignmentId: string; word: string; action: StatusAction | null; note?: string; at?: Date; fee?: number; collected?: number; eventId?: string };
/** Reads a webhook body; null when it isn't about a parcel (a test call, for instance). */
export function readWebhook(d: CourierDefinition, json: unknown): CourierReport | null {
  const w = d.webhook;
  if (!w) return null;
  const consignmentId = readText(json, w.consignmentPath), word = readText(json, w.statusPath);
  if (!consignmentId || !word) return null;
  return { consignmentId, word, action: statusAction(d, word), note: readText(json, w.notePath)?.slice(0, 300), at: readTime(json, w.timePath), fee: readTaka(json, w.feePath), collected: readTaka(json, w.collectedPath), eventId: readText(json, w.idPath) };
}
/** Without `phone` (public pages), a link that would show it is left out. */
export const trackingLink = (d: Pick<CourierDefinition, "trackingUrl">, p: { trackingCode: string; consignmentId: string; phone?: string }): string | null =>
  d.trackingUrl && (p.phone || !/\{\{\s*phone\b/.test(d.trackingUrl)) ? String(fill(d.trackingUrl, { fields: {}, ...p }, encodeURIComponent)) : null;

// ── checking a definition ───────────────────────────────────────────────────────
/** An example parcel, for previews and tests. */
export const SAMPLE_ORDER: NonNullable<CourierVars["order"]> = {
  number: "ORD1-2026-00042", name: "Rahim Uddin", phone: "01712345678", address: "House 5, Road 3, Mirpur, Dhaka", district: "Dhaka", upazila: "Mirpur", division: "Dhaka", cod: 125000, total: 125000, weightKg: 1.5,
  quantity: 2, items: "Table fan × 1, LED bulb × 1", note: "Call before coming", shop: "Example Shop", shopPhone: "01812345678", shopAddress: "Uttara, Dhaka",
};
export type DefinitionProblem = { path: string; message: string };
const PUBLIC_URL = /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/|$)/i;
/** Everything that would make a definition fail later, in words for the person filling it in. */
export function definitionProblems(d: CourierDefinition, opts: { allowLocal?: boolean } = {}): DefinitionProblem[] {
  const out: DefinitionProblem[] = [];
  const bad = (path: string, message: string) => out.push({ path, message });
  const okUrl = (u: string) => PUBLIC_URL.test(u) || (!!opts.allowLocal && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(u));
  if (!/^[a-z][a-z0-9_]{1,29}$/.test(d.key)) bad("key", "2 to 30 small letters, digits or _");
  if (!d.name.trim()) bad("name", "Enter the courier's name");
  if (d.website && !PUBLIC_URL.test(d.website)) bad("website", "A full https:// address");
  if (d.trackingUrl && !PUBLIC_URL.test(d.trackingUrl)) bad("trackingUrl", "A full https:// address");
  const keys = d.fields.map((f) => f.key);
  d.fields.forEach((f, i) => {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(f.key)) bad(`fields.${i}.key`, "Small letters, digits or _");
    if (keys.indexOf(f.key) !== i) bad(`fields.${i}.key`, "This key is used twice");
    if (!f.label.trim()) bad(`fields.${i}.label`, "Enter a label");
  });
  if (d.key === "manual" && d.api) bad("api", "\"manual\" is for parcels booked by hand");
  if (!d.api) return out;
  if (!d.baseUrl?.live || !okUrl(d.baseUrl.live)) bad("baseUrl.live", "A full https:// address");
  if (d.baseUrl?.sandbox && !okUrl(d.baseUrl.sandbox)) bad("baseUrl.sandbox", "A full https:// address");
  if (!d.book) bad("book", "Say how a parcel is booked");
  else if (!d.book.consignmentPath.trim()) bad("book.consignmentPath", "Where in the answer is the consignment number?");
  if (d.login && !d.login.tokenPath.trim()) bad("login.tokenPath", "Where in the answer is the token?");
  if (d.status && !d.status.statusPath.trim()) bad("status.statusPath", "Where in the answer is the status?");
  if (d.history) {
    if (!d.history.deliveredPath.trim()) bad("history.deliveredPath", "Where in the answer is the number of delivered parcels?");
    if (!d.history.returnedPath?.trim() && !d.history.totalPath?.trim()) bad("history.returnedPath", "Where is the number of returned parcels, or of all parcels?");
    if (!/\{\{\s*phone\b/.test(JSON.stringify([d.history.path, d.history.headers, d.history.body]))) bad("history.path", "The request needs {{phone}} somewhere");
  }
  if (d.webhook) {
    if (!d.webhook.consignmentPath.trim()) bad("webhook.consignmentPath", "Where is the consignment number?");
    if (!d.webhook.statusPath.trim()) bad("webhook.statusPath", "Where is the status?");
    if ((d.webhook.auth.kind === "header" || d.webhook.auth.kind === "hmac") && !d.webhook.auth.header?.trim()) bad("webhook.auth.header", "Which header holds it?");
  }
  if ((d.status || d.webhook) && !Object.values(d.statuses).includes("delivered")) bad("statuses", "Say which of the courier's words means delivered");
  for (const [w, a] of Object.entries(d.statuses)) if (!STATUS_ACTIONS.includes(a)) bad(`statuses.${w}`, "Unknown meaning");

  const levels = (d.areas ?? []).map((a) => a.key);
  const order = Object.keys(SAMPLE_ORDER);
  const checkText = (at: string, s: string, allow: { order?: boolean; consignment?: boolean; phone?: boolean; token?: boolean; levels?: string[] }) => {
    if ((s.match(/\{\{/g) ?? []).length !== [...s.matchAll(SLOT)].length) bad(at, "A {{ … }} isn't closed");
    for (const m of s.matchAll(SLOT)) {
      const slot = parseSlot(m[1]);
      for (const p of [slot.path, ...slot.filters.filter((f) => f.name === "basic" && f.arg).map((f) => f.arg!)]) {
        const [head, ...rest] = p.split("."), name = rest.join(".");
        const ok = head === "fields" ? keys.includes(name) : head === "token" ? !!allow.token && !!d.login && !name : head === "consignmentId" || head === "trackingCode" ? !!allow.consignment && !name
          : head === "order" ? !!allow.order && order.includes(name) : head === "phone" ? !!allow.phone && !name : head === "area" ? !!allow.levels?.includes(name.replace(/_name$/, "")) : false;
        if (!ok) bad(at, `{{${p}}} isn't known here`);
      }
      for (const f of slot.filters) if (!FILTERS[f.name]) bad(at, `"${f.name}" isn't a known change`);
    }
  };
  const checkJson = (at: string, j: Json, allow: Parameters<typeof checkText>[2]) => {
    if (typeof j === "string") checkText(at, j, allow);
    else if (j && typeof j === "object") for (const [k, v] of Object.entries(j)) checkJson(`${at}.${k}`, v as Json, allow);
  };
  const checkCall = (at: string, c: CourierCall | undefined, allow: Parameters<typeof checkText>[2]) => {
    if (!c) return;
    if (!c.path.trim()) bad(`${at}.path`, "Enter the address of this request");
    if (/^[a-z]+:/i.test(c.path) && !okUrl(c.path)) bad(`${at}.path`, "A path, or a full https:// address");
    if (/^[a-z]+:\/\/[^/]*\{\{/i.test(c.path)) bad(`${at}.path`, "The server's name can't come from a template");
    checkText(`${at}.path`, c.path, allow);
    for (const [k, v] of Object.entries(c.headers ?? {})) checkText(`${at}.headers.${k}`, v, allow);
    if (c.body !== undefined) checkJson(`${at}.body`, c.body, allow);
  };
  for (const [k, v] of Object.entries(d.headers ?? {})) checkText(`headers.${k}`, v, { token: true });
  checkCall("login", d.login, {});
  checkCall("test", d.test, { token: true });
  checkCall("stores", d.stores, { token: true });
  (d.areas ?? []).forEach((a, i) => {
    if (!/^[a-z][a-z0-9_]{0,29}$/.test(a.key) || a.key.endsWith("_name") || levels.indexOf(a.key) !== i) bad(`areas.${i}.key`, "A short name, used once");
    checkCall(`areas.${i}`, a, { token: true, levels: levels.slice(0, i) });
  });
  checkCall("book", d.book, { token: true, order: true, levels });
  checkCall("cancel", d.cancel, { token: true, consignment: true });
  checkCall("status", d.status, { token: true, consignment: true });
  checkCall("history", d.history, { token: true, phone: true });
  if (d.trackingUrl) checkText("trackingUrl", d.trackingUrl, { consignment: true, phone: true });
  return out;
}
