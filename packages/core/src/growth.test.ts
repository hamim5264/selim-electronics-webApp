import { describe, expect, it } from "vitest";
import { MOMENT_TEXT, ORDER_MOMENTS, campaignParts, defaultGrowth, feedCsv, feedRow, feedXml, fillText, isGtin, metaName, metaPhone, momentOf, nextOfferTime, normalTrx, offersAllowed, readGrowthDoc, smsTaka, starsOf, tiktokPhone, timeLeft, videoEmbed, waParam, waTemplateOk } from "./growth.ts";
import { smsSegments } from "./khata.ts";
import { checkoutGate, defaultStoreSettings, payNowOf } from "./storefront.ts";

const dhaka = (s: string) => new Date(`${s}+06:00`);

describe("order messages", () => {
  it("one moment per step, none while a payment is awaited", () => {
    expect(momentOf(null, "new")).toBe("received");
    expect(momentOf(null, "pending_payment")).toBeNull();
    expect(momentOf("pending_payment", "new")).toBe("received");
    expect(momentOf("on_hold", "new")).toBeNull();
    expect(momentOf("pending_payment", "cancelled")).toBeNull();
    expect(momentOf("confirmed", "cancelled")).toBe("cancelled");
    expect(momentOf("packed", "shipped")).toBe("shipped");
    expect(momentOf("new", "packed")).toBeNull();
  });
  it("English texts stay English SMS, and the texts we suggest are short", () => {
    const v = { shop: "Selim Electronics", order: "ORD1-2026-00042", amount: smsTaka(125050, "en"), courier: "Steadfast", tracking: "https://steadfast.com.bd/t/ABC123456" };
    expect(v.amount).toBe("Tk 1,250.50");
    for (const m of ORDER_MOMENTS) {
      expect(smsSegments(fillText(MOMENT_TEXT[m].en, v))).toBe(1);
      expect(smsSegments(fillText(MOMENT_TEXT[m].bn, { ...v, amount: smsTaka(125000, "bn") }))).toBeLessThanOrEqual(2);
    }
    expect(fillText("a {tracking} b", { tracking: "" })).toBe("a b");
  });
});

describe("settings", () => {
  it("what an old document lacks comes from the defaults", () => {
    const s = readGrowthDoc({ unfinished: { keepDays: 7 }, orders: { moments: { shipped: { on: true } } } });
    expect(s.unfinished).toMatchObject({ keepDays: 7, on: true, sms: { on: false } });
    expect(s.orders.moments.shipped).toMatchObject({ on: true, bn: MOMENT_TEXT.shipped.bn });
    expect(readGrowthDoc(null)).toEqual(defaultGrowth());
  });
});

describe("the shop's own wallet number", () => {
  it("compares transaction numbers the same way however they are typed", () => {
    expect(normalTrx(" 8n7a 6d5c4b ")).toBe("8N7A6D5C4B");
    expect(normalTrx("৮N7A6D5C4B")).toBe("8N7A6D5C4B");
    expect(normalTrx("paid")).toBeNull();
    expect(normalTrx("abcdefgh")).toBeNull();
  });
  it("counts like money paid first", () => {
    const s = defaultStoreSettings({ nameEn: "Shop", phone: "01700000000" });
    expect(payNowOf("wallet", 1000, 60)).toBe(1000);
    expect(payNowOf("wallet_advance", 1000, 60)).toBe(60);
    const always = { checkout: { ...s.checkout, advanceDeliveryCharge: "always" as const } };
    expect(checkoutGate(always, null, "cod", { verified: true, payNow: 0, deliveryCharge: 60 }).met).toBe(false);
    expect(checkoutGate(always, null, "wallet_advance", { verified: false, payNow: 60, deliveryCharge: 60 }).met).toBe(true);
    expect(checkoutGate(s, { level: "high" }, "wallet_advance", { verified: false, payNow: 0, deliveryCharge: 0 }).met).toBe(false);
  });
});

describe("campaigns", () => {
  it("only between 10:00 and 20:00 in Dhaka", () => {
    expect(offersAllowed(dhaka("2026-12-16T10:00:00"))).toBe(true);
    expect(offersAllowed(dhaka("2026-12-16T19:59:00"))).toBe(true);
    expect(offersAllowed(dhaka("2026-12-16T20:00:00"))).toBe(false);
    expect(nextOfferTime(dhaka("2026-12-16T21:00:00")).toISOString()).toBe(dhaka("2026-12-17T10:00:00").toISOString());
    expect(nextOfferTime(dhaka("2026-12-16T03:00:00")).toISOString()).toBe(dhaka("2026-12-16T10:00:00").toISOString());
  });
  it("a long or Bangla name can cost a part more", () => {
    const body = `Hi {name}, ${"x".repeat(145)}`, v = { shop: "S", coupon: "", stop: "" };
    expect(campaignParts(body, { ...v, name: "Al" })).toBe(1);
    expect(campaignParts(body, { ...v, name: "Muhammad Alauddin" })).toBe(2);
    expect(campaignParts(body, { ...v, name: "করিম" })).toBe(3);
  });
});

describe("ad networks", () => {
  it("phones and names as their documents ask before hashing", () => {
    expect(metaPhone("01712345678")).toBe("8801712345678");
    expect(tiktokPhone("01712345678")).toBe("+8801712345678");
    expect(metaName("Md. Rahim Uddin")).toEqual({ fn: "md", ln: "rahimuddin" });
    expect(metaName("করিম মিয়া")).toEqual({ fn: "করিম", ln: "মিয়া".normalize("NFC") });
    expect(metaName("")).toEqual({ fn: "", ln: "" });
  });
});

describe("WhatsApp templates", () => {
  it("only known words, and no new lines in a word", () => {
    expect(waTemplateOk("order", { name: "order_update", lang: "bn", params: ["customer", "message"] })).toBe(true);
    expect(waTemplateOk("receipt", { name: "x", lang: "en_US", params: ["tracking"] })).toBe(false);
    expect(waTemplateOk("receipt", { name: "Has Space", lang: "en", params: [] })).toBe(false);
    expect(waParam("a\n\nb      c")).toBe("a b   c");
    expect(waParam("")).toBe("-");
  });
});

describe("sales pages", () => {
  it("videos, real end dates and real stars", () => {
    expect(videoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ?t=3")).toContain("/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(videoEmbed("javascript:alert(1)")).toBeNull();
    const now = Date.parse("2026-12-16T00:00:00Z");
    expect(timeLeft("2026-12-17T01:02:03Z", now)).toEqual({ d: 1, h: 1, m: 2, s: 3 });
    expect(timeLeft("2026-12-15T00:00:00Z", now)).toBeNull();
    expect(timeLeft(null, now)).toBeNull();
    expect(starsOf(3, 13)).toBe(4.3);
    expect(starsOf(0, 0)).toBeNull();
  });
});

describe("product feed", () => {
  const item = { id: "p1", title: "Fan & <Light>", description: "", link: "https://s.test/p/fan", image: "https://s.test/a.webp", price: 150000, salePrice: 125050, inStock: true, brand: "", gtin: "2000000000017", group: "", type: "Fans" };
  it("only real GTINs", () => {
    expect(isGtin("4006381333931")).toBe(true);
    expect(isGtin("4006381333932")).toBe(false);
    expect(isGtin("2000000000015")).toBe(false); // made by the shop
  });
  it("Google's words, escaped", () => {
    expect(feedRow(item)).toMatchObject({ price: "1500.00 BDT", sale_price: "1250.50 BDT", availability: "in_stock", identifier_exists: "no", gtin: "", description: "Fan & <Light>" });
    const x = feedXml({ name: "A & B", url: "https://s.test" }, [item]);
    expect(x).toContain("<g:title>Fan &amp; &lt;Light&gt;</g:title>");
    expect(x).not.toContain("<g:gtin>");
    expect(feedCsv([{ ...item, title: 'He said "hi", ok' }]).split("\r\n")[1]).toContain('"He said ""hi"", ok"');
  });
});
