// Phase G acceptance rules (docs/phase-G §8): staff and roles, settings saves, notifications, SMS credits, hardware encoders.
import { describe, expect, it } from "vitest";
import { buildSeed } from "../mock/seed";
import type { Tenant } from "../types";
import { NAV_PERMISSION, WRITE_PERMISSION } from "../../merchant/access";
import { EscPos, dotsFor, testPage, twoCol } from "../../hardware/escpos";
import { toBitmap } from "../../hardware/raster";
import { ean13CheckDigit, internalBarcode, tsplLabel, zplLabel } from "../../hardware/tspl";
import { capabilities, capabilityNote } from "../../hardware/capabilities";
import { chunk } from "../../hardware/printing";
import {
  buySmsTx, exportCsv, markNoticesTx, noticeAudience, receiptTemplateFor, requestMaskingTx, saveReceiptTx, savePaymentsTx, saveSettingsTx,
  saveTaxTx, scanNoticesTx, sectionVersion, smsCreditBalance, toCsv, vatStatusOn,
} from "./config";
import { queueMessageTx } from "./ledger";
import { migrateShop } from "./migrate";
import { computeCart, parseScaleBarcode } from "./posMath";
import { buildShopSeed } from "./seed";
import {
  ALL_PERMISSIONS, acceptInviteTx, deleteRoleTx, inviteMemberTx, logOverrideTx, memberAllows, memberBranches, pinApprover, saveRoleTx,
  setMemberStatusTx, setPinTx, updateMemberTx,
} from "./team";
import type { ShopDb } from "./types";

const NOW = new Date("2026-12-10T06:00:00Z"); // midday in Dhaka: outside SMS quiet hours
const ctx = { now: NOW, by: "Owner" };
const tenants = buildSeed().tenants;
const T = (slug: string) => tenants.find(t => t.slug === slug) as Tenant;
const fresh = (): ShopDb => buildShopSeed(T("selim-electronics"), NOW);
const STAFF = { maxStaff: 10 };

describe("staff and roles", () => {
  it("seeds an owner, a cashier and a manager on the six system roles", () => {
    const db = fresh();
    expect(db.members.filter(m => m.status === "active").map(m => m.roleId)).toEqual(expect.arrayContaining(["role_owner", "role_cashier", "role_manager"]));
    expect(db.roles.filter(r => r.system)).toHaveLength(6);
    expect(db.roles.every(r => r.permissions.every(p => ALL_PERMISSIONS.includes(p)))).toBe(true);
  });

  it("every page and write gate names a real permission", () => {
    for (const p of Object.values(NAV_PERMISSION)) expect(ALL_PERMISSIONS).toContain(p);
    for (const list of Object.values(WRITE_PERMISSION)) for (const p of list) expect(ALL_PERMISSIONS).toContain(p);
  });

  it("a cashier can sell but can't void, see profit, or change settings; the owner can do everything", () => {
    const db = fresh();
    const cashier = db.members.find(m => m.roleId === "role_cashier")!;
    const owner = db.members.find(m => m.owner)!;
    expect(memberAllows(db, cashier, "pos.create")).toBe(true);
    for (const p of ["sales.void", "reports.profit.view", "settings.manage", "cash.view_expected"]) expect(memberAllows(db, cashier, p)).toBe(false);
    expect(ALL_PERMISSIONS.every(p => memberAllows(db, owner, p))).toBe(true);
  });

  it("invites check the phone, duplicates, the owner role and the plan's staff limit", () => {
    const db = fresh();
    const base = { name: "Rafi", phone: "01911222333", roleId: "role_cashier", branchIds: [] };
    expect(() => inviteMemberTx(db, { ...base, phone: "12345" }, ctx, STAFF)).toThrow(/valid Bangladeshi/);
    expect(() => inviteMemberTx(db, { ...base, roleId: "role_owner" }, ctx, STAFF)).toThrow(/one owner/);
    expect(() => inviteMemberTx(db, base, ctx, { maxStaff: db.members.filter(m => m.status !== "deactivated").length })).toThrow(/plan allows/);
    const d = inviteMemberTx(db, base, ctx, STAFF);
    const m = d.members.find(x => x.name === "Rafi")!;
    expect(m.status).toBe("invited");
    expect(m.phone).toBe("+8801911222333");
    expect(() => inviteMemberTx(d, base, ctx, STAFF)).toThrow(/already on your team/);
    expect(d.audit[0].action).toBe("staff.invite");
  });

  it("accepting an invite needs a PIN that is 4–6 digits, not trivial and not someone else's", () => {
    const d = inviteMemberTx(fresh(), { name: "Rafi", phone: "01911222333", roleId: "role_cashier", branchIds: [] }, ctx, STAFF);
    const id = d.members.find(x => x.name === "Rafi")!.id;
    expect(() => acceptInviteTx(d, id, "12", ctx)).toThrow(/4 to 6 digits/);
    expect(() => acceptInviteTx(d, id, "1111", ctx)).toThrow(/harder to guess/);
    expect(() => acceptInviteTx(d, id, "2580", ctx)).toThrow(/Another staff member/);
    const ok = acceptInviteTx(d, id, "4826", ctx);
    expect(ok.members.find(x => x.id === id)!.status).toBe("active");
    expect(() => acceptInviteTx(ok, id, "4826", ctx)).toThrow(/already used/);
    expect(setPinTx(ok, id, "7391", ctx).members.find(x => x.id === id)!.pin).toBe("7391");
  });

  it("the owner can't be deactivated or re-roled; reactivating counts against the limit", () => {
    const db = fresh();
    const owner = db.members.find(m => m.owner)!;
    const cashier = db.members.find(m => m.roleId === "role_cashier")!;
    expect(() => setMemberStatusTx(db, owner.id, "deactivated", ctx, STAFF)).toThrow(/owner/);
    expect(() => updateMemberTx(db, owner.id, { roleId: "role_cashier" }, ctx)).toThrow(/owner's role/);
    const off = setMemberStatusTx(db, cashier.id, "deactivated", ctx, STAFF);
    expect(memberAllows(off, off.members.find(m => m.id === cashier.id), "pos.create")).toBe(false);
    const seats = off.members.filter(m => m.status !== "deactivated").length;
    expect(() => setMemberStatusTx(off, cashier.id, "active", ctx, { maxStaff: seats })).toThrow(/plan allows/);
  });

  it("branch-limited members only pick their branches", () => {
    const db = fresh();
    const m = { ...db.members.find(x => x.roleId === "role_cashier")!, branchIds: ["b2"] };
    expect(memberBranches(m, ["b1", "b2"])).toEqual(["b2"]);
    expect(memberBranches({ ...m, branchIds: [] }, ["b1", "b2"])).toEqual(["b1", "b2"]);
  });

  it("custom roles: system roles are locked, unknown permissions dropped, roles in use can't be deleted", () => {
    const db = fresh();
    expect(() => saveRoleTx(db, { id: "role_cashier", name: "X", nameBn: "", permissions: [], discountLimitPct: 0 }, ctx)).toThrow(/System roles/);
    expect(() => saveRoleTx(db, { name: "cashier", nameBn: "", permissions: [], discountLimitPct: 0 }, ctx)).toThrow(/exists/);
    const r = saveRoleTx(db, { name: "Senior cashier", nameBn: "", permissions: ["pos.view", "pos.create", "sales.void", "made.up"], discountLimitPct: 10 }, ctx);
    expect(r.db.roles.find(x => x.id === r.id)!.permissions).toEqual(["pos.view", "pos.create", "sales.void"]);
    const d = updateMemberTx(r.db, db.members.find(m => m.roleId === "role_cashier")!.id, { roleId: r.id }, ctx);
    expect(() => deleteRoleTx(d, r.id, ctx)).toThrow(/Move them/);
    expect(() => deleteRoleTx(d, "role_manager", ctx)).toThrow(/System roles/);
  });

  it("a manager PIN approves an action the cashier lacks, and both are logged", () => {
    const db = fresh();
    expect(pinApprover(db, "2580", "sales.void")).toBeNull(); // the cashier's own PIN
    const mgr = pinApprover(db, "1357", "sales.void");
    expect(mgr?.roleId).toBe("role_manager");
    const d = logOverrideTx(db, mgr!, "sales.void", "Wrong item", { now: NOW, by: "Arif Hasan" });
    expect(d.audit[0]).toMatchObject({ action: "pin.override", target: "sales.void", by: "Arif Hasan" });
    expect(d.audit[0].detail).toMatch(/approved by Shirin Sultana/);
  });
});

describe("settings", () => {
  it("a save made on a stale version is refused", () => {
    const db = fresh();
    const v = sectionVersion(db, "business");
    const a = saveSettingsTx(db, "business", { nameEn: "A" }, v, ctx);
    expect(sectionVersion(a, "business")).toBe(v + 1);
    expect(() => saveSettingsTx(a, "business", { nameEn: "B" }, v, ctx)).toThrow(/Someone else saved/);
  });

  it("changing VAT status needs a BIN and an effective date, and reports split at that date", () => {
    const db = fresh();
    const input = { vat: { ...db.settings.vat, status: "vat" as const, bin: "" }, tax: { sdRate: 0, pricesIncludeVat: true, efdMode: "none" as const }, buyerInfoThreshold: db.settings.buyerInfoThreshold };
    const { history: _h, ...tax } = db.settings.tax;
    const t = { ...tax, ...input.tax };
    expect(() => saveTaxTx(db, { ...input, tax: t }, undefined, ctx)).toThrow(/13-digit BIN/);
    const withBin = { ...input, tax: t, vat: { ...input.vat, bin: "0012345678901" } };
    if (db.settings.vat.status !== "vat") {
      expect(() => saveTaxTx(db, withBin, undefined, ctx)).toThrow(/takes effect/);
      const d = saveTaxTx(db, { ...withBin, effectiveFrom: "2026-12-01" }, undefined, ctx);
      expect(vatStatusOn(d, "2026-12-05")).toBe("vat");
      expect(vatStatusOn(d, "2026-11-20")).toBe(db.settings.vat.status);
    }
  });

  it("receipt saves are versioned and old sales keep the template they were printed with", () => {
    const db = fresh();
    const a = saveReceiptTx(db, { ...db.settings.receipt, footer: "Version one" }, db.settings.receiptX, undefined, ctx);
    const v1 = a.settings.receiptX.version;
    const b = saveReceiptTx(a, { ...a.settings.receipt, footer: "Version two" }, a.settings.receiptX, undefined, ctx);
    expect(b.settings.receiptX.version).toBe(v1 + 1);
    expect(receiptTemplateFor(b.settings, v1).receipt.footer).toBe("Version one");
    expect(receiptTemplateFor(b.settings, undefined).receipt.footer).toBe("Version two");
  });

  it("the gateway secret is write-only: only 'set' and the last 4 characters are stored", () => {
    const db = fresh();
    const input = { payments: db.settings.payments, pay: db.settings.pay, mdr: db.settings.mdr };
    const d = savePaymentsTx(db, { ...input, newSecret: "storepass-9876" }, undefined, ctx);
    expect(d.settings.pay.gateway).toMatchObject({ secretSet: true, secretLast4: "9876" });
    expect(JSON.stringify(d)).not.toContain("storepass-9876");
    expect(d.audit[0].action).toBe("settings.secret_set");
    // saving without a new secret keeps it
    expect(savePaymentsTx(d, { ...input, pay: d.settings.pay }, undefined, ctx).settings.pay.gateway.secretSet).toBe(true);
  });

  it("CSV export escapes commas and quotes and starts with a BOM for Excel", () => {
    expect(toCsv(["a", "b"], [["x,y", 'say "hi"']])).toBe('﻿a,b\n"x,y","say ""hi"""');
    const csv = exportCsv(fresh(), "products");
    expect(csv.split("\n")[0]).toBe("﻿sku,name_en,name_bn,barcode,price,cost,vat_rate,archived");
    expect(csv.split("\n").length).toBeGreaterThan(5);
  });
});

describe("notifications", () => {
  it("a scan raises each event once; running it again adds nothing", () => {
    const db = fresh();
    const usage = [{ key: "limit.products", label: "Products", labelBn: "পণ্য", used: 90, max: 100 }];
    const a = scanNoticesTx(db, ctx, usage);
    expect(a.added).toBeGreaterThan(0);
    expect(a.db.notices.some(n => n.kind === "plan_usage" && /80% used/.test(n.title))).toBe(true);
    expect(scanNoticesTx(a.db, ctx, usage).added).toBe(0);
    const read = markNoticesTx(a.db, "all", ctx);
    expect(read.notices.every(n => n.readAt)).toBe(true);
  });

  it("who sees a notice follows the rules: large discounts go to the owner only by default", () => {
    const prefs = fresh().settings.notify;
    expect(noticeAudience(prefs, "large_discount", "owner")).toBe(true);
    expect(noticeAudience(prefs, "large_discount", "manager")).toBe(false);
    expect(noticeAudience(prefs, "online_order", "none")).toBe(false);
  });
});

describe("SMS credits", () => {
  it("bought credits carry SMS past the monthly allowance, then sends are blocked", () => {
    let db = fresh();
    const msg = { channel: "sms" as const, to: "01711000000", kind: "receipt" as const, body: "Thanks for shopping" };
    // allowance 0: without credits it's blocked
    expect(queueMessageTx(db, msg, ctx, { smsLimit: 0 }).message.status).toBe("blocked_limit");
    db = buySmsTx(db, 500, ctx);
    expect(smsCreditBalance(db)).toBe(500 + smsCreditBalance(fresh()));
    const r = queueMessageTx(db, msg, ctx, { smsLimit: 0 });
    expect(r.message.status).toBe("sent");
    expect(smsCreditBalance(r.db)).toBe(smsCreditBalance(db) - 1);
    expect(() => requestMaskingTx(db, "X", ctx)).toThrow(/3 to 11/);
    expect(requestMaskingTx(db, "SELIM ELEC", ctx).settings.sms.maskingStatus).toBe("requested");
  });
});

describe("POS settings", () => {
  it("rounding to ৳5 and scale barcodes with configurable decimals", () => {
    const c = computeCart([{ unitPrice: 12300, qty: 1, vatRate: 0, priceIncludesVat: true }], undefined, { rounding: true, step: 5 });
    expect(c.total).toBe(12500);
    expect(c.rounding).toBe(200);
    expect(parseScaleBarcode("2012345012500", { prefix: "20", itemDigits: 5, valueDigits: 5, mode: "weight" })).toEqual({ item: "12345", qty: 1.25 });
    expect(parseScaleBarcode("2012345012500", { prefix: "20", itemDigits: 5, valueDigits: 5, mode: "weight", decimals: 2 })).toEqual({ item: "12345", qty: 12.5 });
    expect(parseScaleBarcode("2012345012500", { prefix: "20", itemDigits: 5, valueDigits: 5, mode: "price" })).toEqual({ item: "12345", price: 1250 }); // 012.50 taka
  });
});

describe("migration", () => {
  it("a schema 4 shop gets a team, notices and SMS credits", () => {
    const db = fresh() as unknown as Record<string, unknown>;
    const { members: _m, roles: _r, notices: _n, smsCredits: _s, ...rest } = db;
    const { notify: _no, sms: _sm, versions: _v, business: _b, ...settings } = db.settings as Record<string, unknown>;
    const old = { ...rest, schema: 4, settings };
    const up = migrateShop(old, { name: "Selim Uddin", phone: "+8801711111111" })!;
    expect(up.schema).toBe(6);
    expect(up.members.find(m => m.owner)?.name).toBe("Selim Uddin");
    expect(up.roles.length).toBe(6);
    expect(up.notices).toEqual([]);
    expect(up.settings.notify.rules.online_order.to).toContain("owner");
  });
});

describe("printer encoders", () => {
  it("ESC/POS: init, cut and drawer kick bytes; two-column lines fit the paper", () => {
    const b = new EscPos().init().cut().drawer().bytes();
    expect([...b]).toEqual([0x1b, 0x40, 0x1d, 0x56, 0x42, 0x00, 0x1b, 0x70, 0x00, 0x19, 0xfa]);
    expect(twoCol("Total", "৳1,250", 32)).toHaveLength(32);
    expect(new EscPos().text("দাম").bytes()).toEqual(Uint8Array.from([0x3f, 0x3f, 0x3f]));
    const page = testPage({ shop: "Selim", paper: 80, autoCut: true, drawerKick: false, at: NOW });
    expect(page[page.length - 1]).toBe(0x00); // ends with the cut
  });

  it("raster: 1-bit packing, MSB first, sent in bands of at most 255 rows", () => {
    const bmp = toBitmap([0, 255, 0, 255, 0, 255, 0, 255, 0], 9, 1);
    expect(bmp.data).toEqual(Uint8Array.from([0b10101010, 0b10000000]));
    const tall = { width: 8, height: 300, data: new Uint8Array(300) };
    const bytes = [...new EscPos().raster(tall).bytes()];
    const headers = bytes.filter((x, i) => x === 0x1d && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x30).length;
    expect(headers).toBe(2);
    expect(bytes.length).toBe(2 * 8 + 300);
    expect(dotsFor(58)).toBe(384);
  });

  it("labels: EAN-13 check digits, internal barcodes, TSPL and ZPL output", () => {
    expect(ean13CheckDigit("590123412345")).toBe(7);
    const code = internalBarcode("200", 42);
    expect(code).toHaveLength(13);
    expect(Number(code[12])).toBe(ean13CheckDigit(code.slice(0, 12)));
    const item = { name: "USB cable", price: "৳250", barcode: code };
    expect(tsplLabel(item, "38x25", { barcode: "ean13", copies: 2 })).toMatch(/SIZE 38 mm,25 mm[\s\S]*PRINT 2/);
    expect(zplLabel(item, "50x25", { barcode: "code128" })).toMatch(/^\^XA[\s\S]*\^XZ$/);
  });

  it("connection support depends on the browser and a secure page; big jobs are chunked", () => {
    const none = capabilities({}, true);
    expect(none.usb || none.serial || none.bluetooth).toBe(false);
    expect(capabilityNote(none, "usb")).toBeTruthy();
    expect(capabilities({ usb: {} }, false).usb).toBe(false);
    expect(chunk(new Uint8Array(1000), 512).map(c => c.length)).toEqual([512, 488]);
  });
});
