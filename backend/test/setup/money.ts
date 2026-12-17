import type pg from "pg";
import { newId } from "../../src/common/ids.js";
import type { Client } from "./shop.js";
import { tillShop } from "./till.js";

export type MoneyShop = Awaited<ReturnType<typeof moneyShop>>;
let phone = 10_000_000;

/** A shop with a till and helpers for customers, khata, cards and offers. */
export async function moneyShop(url: string, staff: Client, admin: pg.Client, plan = "plan_enterprise") {
  const s = await tillShop(url, staff, admin, plan);
  const customer = async (more: Record<string, unknown> = {}) => (await s.ok(s.post("/customers", { nameEn: "Karim", phone: `018${++phone}`, ...more }))) as { id: string; [k: string]: any };
  const balance = async (id: string) => {
    const c = await s.ok(s.get(`/customers/${id}`));
    return { due: c.due as number, points: c.points as number };
  };
  const khata = (id: string, body: object, c: Client = s.owner) => s.post(`/customers/${id}/khata`, body, newId(), c);
  const ledger = async (id: string) => (await s.ok(s.get(`/customers/${id}/khata`))).items as any[];
  const card = async (amount: number, more: object = {}) => (await s.ok(s.post("/gift-cards", { amount, method: "cash", branchId: s.branch1, sessionId: s.session1, ...more }))).card;
  const cardNow = async (code: string) => (await s.ok(s.get(`/gift-cards/${code}`))).card;
  const offer = async (more: object) => s.ok(s.post("/promotions", { name: "Offer", type: "percent_off", value: 10, scope: { all: true }, channels: ["pos"], startsAt: new Date(Date.now() - 60_000).toISOString(), stackable: false, active: true, priority: 0, ...more }));
  const loyalty = async (more: object = {}) => {
    const v = (await s.ok(s.get("/settings"))).loyalty.version;
    return s.ok(s.put("/settings/loyalty", { loyalty: { enabled: true, earnPer100: 1, redeemValuePerPoint: 100, minRedeem: 10, expiryMonths: null, excludePromoItems: false, ...more } }, { "if-match": String(v) }));
  };
  return { ...s, customer, balance, khata, ledger, card, cardNow, offer, loyalty };
}
export const codeOf = (r: { body: any }) => r.body?.error?.code;
