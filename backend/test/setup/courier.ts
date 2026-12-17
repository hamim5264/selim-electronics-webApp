import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { CourierDefinition } from "@devengine/core/couriers/definition";
import { newId } from "../../src/common/ids.js";
import type { Client } from "./shop.js";
import type { Shop } from "./stock.js";

type Seen = { method: string; path: string; headers: Record<string, string | string[] | undefined>; body: any };
export type FakeCourier = Awaited<ReturnType<typeof fakeCourier>>;

/**
 * A courier nobody wrote code for: it signs in for a token, has cities and zones, books, cancels and tells statuses in
 * words of its own. `mode` makes it behave badly.
 */
export async function fakeCourier() {
  const state = {
    seen: [] as Seen[], mode: "ok" as "ok" | "refuse" | "hang_up" | "error" | "strange", keys: { user: "shop@zoom.test", pass: "zoom-password-123" }, tokens: new Set<string>(), logins: 0, next: 1000,
    parcels: new Map<string, { status: string; cod: number; body: any }>(), slowMs: 0, onBook: undefined as ((id: string) => Promise<void>) | undefined, cancelOk: true,
  };
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c)).on("end", () => {
      void (async () => {
        const text = Buffer.concat(parts).toString("utf8"), path = req.url!;
        let body: any;
        try { body = JSON.parse(text); } catch { body = text ? Object.fromEntries(new URLSearchParams(text)) : undefined; }
        state.seen.push({ method: req.method!, path, headers: req.headers, body });
        const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
        if (path === "/api/session") {
          state.logins++;
          if (body?.login !== state.keys.user || body?.secret !== state.keys.pass) return send(401, { problem: { text: "Wrong login" } });
          const t = `tok-${newId()}`;
          state.tokens.add(t);
          return send(200, { session: { key: t, seconds: 3600 } });
        }
        if (!state.tokens.has(String(req.headers["x-zoom-token"] ?? ""))) return send(401, { problem: { text: "Token expired" } });
        if (path === "/api/me") return send(200, { ok: true });
        if (path === "/api/hubs") return send(200, { hubs: [{ code: 7, title: "Uttara hub" }, { code: 8, title: "Mirpur hub" }] });
        if (path === "/api/cities") return send(200, { rows: [{ i: 1, n: "Dhaka" }, { i: 2, n: "Khulna" }] });
        if (path.startsWith("/api/zones?city=")) return send(200, { rows: path.endsWith("=1") ? [{ i: 11, n: "Savar" }, { i: 12, n: "Mirpur" }] : [{ i: 21, n: "Khalishpur" }] });
        if (path === "/api/parcels" && req.method === "POST") {
          if (state.slowMs) await new Promise((r) => setTimeout(r, state.slowMs));
          if (state.mode === "refuse") return send(422, { problem: { text: "Phone number is not valid" } });
          if (state.mode === "error") return send(502, {});
          const id = `ZM${++state.next}`;
          state.parcels.set(id, { status: "Waiting", cod: body.collect, body });
          if (state.mode === "hang_up") return void req.socket.destroy(); // booked, but the answer never arrives
          if (state.mode === "strange") return send(200, { thanks: true });
          await state.onBook?.(id);
          return send(201, { parcel: { ref: id, code: `T-${id}`, price: "65.50" } });
        }
        const m = /^\/api\/parcels\/([^/]+)(\/cancel)?$/.exec(path), p = m && state.parcels.get(m[1]);
        if (!p) return send(404, { problem: { text: "No such parcel" } });
        if (m![2]) {
          if (!state.cancelOk) return send(409, { problem: { text: "Already on the van" } });
          p.status = "Dropped";
          return send(200, { ok: true });
        }
        return send(200, { parcel: { state: p.status, money: p.cod, price: 65.5 } });
      })();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { state, base, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

/** What Super Admin would type in for it. */
export const zoomDefinition = (base: string, key: string, more: Partial<CourierDefinition> = {}): CourierDefinition => ({
  key, name: "Zoom Express", nameBn: "জুম এক্সপ্রেস", api: true, baseUrl: { live: `${base}/api`, sandbox: `${base}/api` },
  fields: [{ key: "user", label: "Login" }, { key: "pass", label: "Password", secret: true }, { key: "hub", label: "Hub", store: true }],
  headers: { "X-Zoom-Token": "{{token}}" },
  login: { method: "POST", path: "/session", type: "form", body: { login: "{{fields.user}}", secret: "{{fields.pass}}" }, tokenPath: "session.key", expiresPath: "session.seconds" },
  test: { method: "GET", path: "/me" },
  stores: { method: "GET", path: "/hubs", listPath: "hubs", idPath: "code", namePath: "title" },
  areas: [
    { key: "city", label: "City", method: "GET", path: "/cities", listPath: "rows", idPath: "i", namePath: "n", match: "district" },
    { key: "zone", label: "Zone", method: "GET", path: "/zones?city={{area.city}}", listPath: "rows", idPath: "i", namePath: "n", match: "upazila" },
  ],
  book: { method: "POST", path: "/parcels", body: { hub: "{{fields.hub | int}}", ref: "{{order.number}}", to: { name: "{{order.name}}", phone: "{{order.phone | phone88}}", address: "{{order.address}}" }, city: "{{area.city | int}}", zone: "{{area.zone | int}}", collect: "{{order.cod | taka}}", grams: "{{order.weightKg | grams}}", memo: "{{order.note}}" }, consignmentPath: "parcel.ref", trackingPath: "parcel.code", feePath: "parcel.price" },
  cancel: { method: "POST", path: "/parcels/{{consignmentId}}/cancel" },
  status: { method: "GET", path: "/parcels/{{consignmentId}}", statusPath: "parcel.state", feePath: "parcel.price", collectedPath: "parcel.money" },
  errorPaths: ["problem.text"],
  statuses: { Waiting: "ignore", Collected: "picked_up", Moving: "in_transit", "With rider": "out_for_delivery", "Not home": "failed_attempt", Done: "delivered", "Going back": "returning", Back: "returned", Dropped: "cancelled", Half: "check" },
  webhook: { auth: { kind: "hmac", header: "X-Zoom-Sign" }, consignmentPath: "parcel", statusPath: "state", notePath: "why", timePath: "when", collectedPath: "money", idPath: "event", reply: { status: 202, body: { got: true } } },
  trackingUrl: "https://zoom.example.com/t/{{trackingCode}}",
  payout: { consignmentId: ["zoom ref"], collected: ["cash"] },
  ...more,
});

/** Adds a courier through the Super Admin API and switches it on. */
export async function addCourier(staff: Client, definition: CourierDefinition) {
  const r = await staff.put(`/platform/couriers/${definition.key}`, { version: 0, active: true, definition, note: "new" });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  return r.body;
}

const phone = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
/** Helpers for taking and shipping orders in a shop. */
export function orderTools(s: Shop) {
  const shipTo = (more: object = {}) => ({ name: "Rahim Uddin", phone: phone(), district: "Dhaka", upazila: "Savar", line: "House 5, Road 3", ...more });
  const body = (lines: { productId: string; qty: number; unitPrice: number }[], more: Record<string, unknown> = {}) => ({ id: newId(), source: "facebook", branchId: s.branch1, shipTo: shipTo(), items: lines, ...more });
  const take = (lines: { productId: string; qty: number; unitPrice: number }[], more: Record<string, unknown> = {}, c?: Client) => s.post("/orders", body(lines, more), newId(), c);
  const act = (id: string, what: string, b: unknown = {}, c?: Client, key = newId()) => s.post(`/orders/${id}/${what}`, b, key, c);
  const packed = async (lines: { productId: string; qty: number; unitPrice: number }[], more: Record<string, unknown> = {}) => {
    const { order } = await s.ok(take(lines, { confirm: true, ...more }));
    return (await s.ok(act(order.id, "pack"))).order;
  };
  const get = async (id: string) => s.ok(s.get(`/orders/${id}`));
  /** booked by hand with this number */
  const shipped = async (lines: { productId: string; qty: number; unitPrice: number }[], more: Record<string, unknown> = {}, courier = "manual", trackingCode = `M-${newId().slice(-10)}`) => {
    const o = await packed(lines, more);
    return (await s.ok(act(o.id, "shipments", { courier, weightKg: 1, trackingCode }))).order;
  };
  const status = (id: string, st: string, more: object = {}, c?: Client) => act(id, "shipment/status", { status: st, ...more }, c);
  return { shipTo, body, take, act, packed, get, shipped, status, phone };
}
