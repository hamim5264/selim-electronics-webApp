import { describe, expect, it } from "vitest";
import { BUILTIN_COURIERS, PATHAO, REDX, STEADFAST } from "./builtin.ts";
import { SAMPLE_ORDER, buildRequest, definitionProblems, readError, readHistory, readList, readText, readTime, readWebhook, statusAction, trackingLink, type CourierDefinition } from "./definition.ts";
import { courierMove } from "../orders.ts";

const order = SAMPLE_ORDER;
describe("courier definitions", () => {
  it("the built-in ones have nothing to correct", () => {
    for (const d of BUILTIN_COURIERS) expect({ key: d.key, problems: definitionProblems(d) }).toEqual({ key: d.key, problems: [] });
  });

  it("books with Steadfast: keys in headers, money in whole taka as a number", () => {
    const r = buildRequest(STEADFAST, STEADFAST.book!, { fields: { api_key: "k1", secret_key: "s1" }, order }, false);
    expect(r).toMatchObject({ method: "POST", url: "https://portal.packzy.com/api/v1/create_order", headers: { "Api-Key": "k1", "Secret-Key": "s1", "Content-Type": "application/json" } });
    expect(JSON.parse(r.body!)).toMatchObject({ invoice: order.number, cod_amount: 1250, recipient_phone: "01712345678" });
  });

  it("books with Pathao: token, ids as numbers, an area that wasn't picked is left out, sandbox address", () => {
    const r = buildRequest(PATHAO, PATHAO.book!, { fields: { store_id: "77" }, token: "t0k", area: { city: "1", zone: "298" }, order: { ...order, weightKg: 0.2 } }, true);
    expect(r.url).toBe("https://courier-api-sandbox.pathao.com/aladdin/api/v1/orders");
    expect(r.headers.Authorization).toBe("Bearer t0k");
    const b = JSON.parse(r.body!);
    expect(b).toMatchObject({ store_id: 77, recipient_city: 1, recipient_zone: 298, item_weight: 0.5, amount_to_collect: 1250, delivery_type: 48 });
    expect(b).not.toHaveProperty("recipient_area");
    expect(buildRequest(PATHAO, PATHAO.login!, { fields: { client_id: "a", client_secret: "b" } }, true, true).headers).not.toHaveProperty("Authorization");
  });

  it("books with RedX: grams, COD as text, the area's name next to its id", () => {
    const b = JSON.parse(buildRequest(REDX, REDX.book!, { fields: { access_token: "x" }, area: { area: "1", area_name: "Mirpur" }, order }, false).body!);
    expect(b).toMatchObject({ parcel_weight: 1500, cash_collection_amount: "1250", delivery_area: "Mirpur", delivery_area_id: 1 });
    expect(b).not.toHaveProperty("pickup_store_id");
  });

  it("values can't change where a request goes or add headers", () => {
    const d: CourierDefinition = { ...STEADFAST, headers: { "X-Key": "{{fields.api_key}}" } };
    const r = buildRequest(d, d.status!, { fields: { api_key: "a\r\nHost: evil" }, consignmentId: "../../admin?x=1#" }, false);
    expect(r.url).toBe("https://portal.packzy.com/api/v1/status_by_cid/..%2F..%2Fadmin%3Fx%3D1%23");
    expect(r.headers["X-Key"]).toBe("a Host: evil");
  });

  it("Basic auth, forms and defaults, for couriers that want them", () => {
    const d: CourierDefinition = {
      key: "other", name: "Other", nameBn: "", api: true, baseUrl: { live: "https://api.example.com" }, fields: [{ key: "user", label: "User" }, { key: "pass", label: "Password", secret: true }], statuses: { Done: "delivered" },
      headers: { Authorization: "Basic {{fields.user | basic:fields.pass}}" },
      book: { method: "POST", path: "/new", type: "form", body: { to: "{{order.phone | phone88}}", cod: "{{order.cod | taka}}", note: "{{order.note | default:none}}" }, consignmentPath: "id" },
    };
    expect(definitionProblems(d)).toEqual([]);
    const r = buildRequest(d, d.book!, { fields: { user: "আলী", pass: "p:w" }, order: { ...order, note: "", cod: 125050 } }, false);
    expect(r.headers.Authorization).toBe(`Basic ${Buffer.from("আলী:p:w").toString("base64")}`);
    expect(r.body).toBe("to=8801712345678&cod=1250.5&note=none");
  });

  it("says what is wrong with a definition", () => {
    const at = (d: Partial<CourierDefinition>) => definitionProblems({ ...STEADFAST, ...d }).map((p) => p.path);
    expect(at({ key: "Bad Key" })).toContain("key");
    expect(at({ baseUrl: { live: "http://portal.packzy.com" } })).toContain("baseUrl.live");
    expect(at({ baseUrl: { live: "https://127.0.0.1/x" } })).toContain("baseUrl.live");
    expect(at({ headers: { A: "{{fields.nope}}" } })).toContain("headers.A");
    expect(at({ book: { ...STEADFAST.book!, body: { a: "{{order.cod | euros}}" } } })).toContain("book.body.a");
    expect(at({ book: { ...STEADFAST.book!, body: { a: "{{order.cod" } } })).toContain("book.body.a");
    expect(at({ test: { method: "GET", path: "https://{{fields.api_key}}/x" } })).toContain("test.path");
    expect(at({ statuses: { pending: "picked_up" } })).toContain("statuses");
    expect(at({ login: { method: "POST", path: "/l", tokenPath: "t", headers: { A: "{{token}}" } } })).toContain("login.headers.A");
  });

  it("reads answers, lists, times, errors and status words", () => {
    expect(readText({ consignment: { consignment_id: 1424107 } }, STEADFAST.book!.consignmentPath)).toBe("1424107");
    expect(readText({ data: { access_token: "q" } }, PATHAO.login!.tokenPath)).toBe("q");
    expect(readList({ data: { data: [{ city_id: 1, city_name: "Dhaka" }, { city_id: 2 }] } }, PATHAO.areas![0])).toEqual([{ id: "1", name: "Dhaka" }]);
    expect(readTime({ t: "2026-12-11 14:05:00" }, "t")?.toISOString()).toBe("2026-12-11T08:05:00.000Z");
    expect(readTime({ t: 1765440300 }, "t")?.getTime()).toBe(1765440300000);
    expect(readTime({ t: "soon" }, "t")).toBeUndefined();
    expect(readError(PATHAO, { message: "Please fix", errors: { recipient_phone: ["The phone is wrong"] } })).toBe("The phone is wrong · Please fix");
    expect(statusAction(PATHAO, "in transit")).toBe("in_transit");
    expect(statusAction(PATHAO, "teleported")).toBeNull();
    expect(trackingLink(STEADFAST, { consignmentId: "1", trackingCode: "A/B" })).toBe("https://steadfast.com.bd/t/A%2FB");
    expect(trackingLink(PATHAO, { consignmentId: "1", trackingCode: "1" })).toBeNull();
  });

  it("reads the webhooks of all three", () => {
    expect(readWebhook(STEADFAST, { notification_type: "delivery_status", consignment_id: 12345, status: "Delivered", cod_amount: 1500, delivery_charge: 100, tracking_message: "Done", updated_at: "2026-12-11 10:00:00" }))
      .toMatchObject({ consignmentId: "12345", action: "delivered", collected: 150000, fee: 10000, note: "Done" });
    expect(readWebhook(PATHAO, { event: "order.delivered", consignment_id: "DL1", collected_amount: 900, timestamp: "2026-12-11T10:00:00Z" })).toMatchObject({ consignmentId: "DL1", action: "delivered", collected: 90000 });
    expect(readWebhook(PATHAO, { event: "webhook_integration" })).toBeNull();
    expect(readWebhook(REDX, { tracking_number: "21A1", status: "agent-returning", timestamp: "2026-12-11T10:00:00Z" })).toMatchObject({ action: "returning" });
  });
});

describe("what a courier's report does", () => {
  it("only moves a parcel forward, and an ended one stays ended", () => {
    expect(courierMove("booked", "delivered")).toBe("delivered"); // skipped steps
    expect(courierMove("in_transit", "picked_up")).toBeNull(); // late
    expect(courierMove("out_for_delivery", "out_for_delivery")).toBeNull(); // twice
    expect(courierMove("failed_attempt", "out_for_delivery")).toBe("out_for_delivery");
    expect(courierMove("delivered", "returned")).toBeNull();
    expect(courierMove("booked", "cancelled")).toBe("cancelled");
    expect(courierMove("in_transit", "cancelled")).toBe("returning");
    expect(courierMove("returning", "delivered")).toBe("delivered");
  });
});

describe("what a courier says about a phone number", () => {
  it("reads delivered and returned, or works the returned ones out of all parcels", () => {
    expect(readHistory({ deliveredPath: "data.ok", returnedPath: "data.back" }, { data: { ok: 12, back: "3" } })).toEqual({ delivered: 12, returned: 3 });
    expect(readHistory({ deliveredPath: "ok", totalPath: "all" }, { ok: 12, all: 15 })).toEqual({ delivered: 12, returned: 3 });
    expect(readHistory({ deliveredPath: "ok", returnedPath: "back" }, { message: "Unknown" })).toBeNull();
  });
  it("says what is missing from the call", () => {
    const at = (history: unknown) => definitionProblems({ ...STEADFAST, history } as CourierDefinition).map((p) => p.path);
    expect(at({ method: "GET", path: "/history/{{phone}}", deliveredPath: "ok", totalPath: "all" })).toEqual([]);
    expect(at({ method: "GET", path: "/history", deliveredPath: "", totalPath: "" })).toEqual(expect.arrayContaining(["history.deliveredPath", "history.returnedPath", "history.path"]));
  });
  it("no built-in courier has one: none of them documents it", () => {
    expect(BUILTIN_COURIERS.some((d) => d.history)).toBe(false);
  });
});
