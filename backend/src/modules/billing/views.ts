import type { ClaimView, CouponView, CreditView, InvoiceView, PaymentView, SenderNameView } from "@devengine/contracts/billing";
import type { Tx } from "../../db/tenant-db.js";
import type { Invoice } from "./account.js";

type Row<K extends "platformPayment" | "paymentAttempt" | "billingCreditEntry" | "smsSenderName" | "platformCoupon"> = NonNullable<Awaited<ReturnType<Tx[K]["findFirst"]>>>;
const iso = (d: Date | null) => d?.toISOString() ?? null;

export const invoiceView = (i: Invoice): InvoiceView => ({
  id: i.id, number: i.number, tenantId: i.tenantId, kind: i.kind as InvoiceView["kind"], status: i.status as InvoiceView["status"], cycle: i.cycle as InvoiceView["cycle"], planVersionId: i.planVersionId, periodStart: i.periodStart.toISOString(), periodEnd: i.periodEnd.toISOString(),
  lines: i.lines as InvoiceView["lines"], subtotal: Number(i.subtotal), discount: Number(i.discount), vatPct: Number(i.vatPct), vat: Number(i.vat), total: Number(i.total), couponCode: i.couponCode, issuer: i.issuer as InvoiceView["issuer"], billedTo: i.billedTo as InvoiceView["billedTo"],
  issuedAt: i.issuedAt.toISOString(), dueAt: i.dueAt.toISOString(), paidAt: iso(i.paidAt), closedAt: iso(i.closedAt), closedReason: i.closedReason,
});
export const paymentView = (p: Row<"platformPayment">): PaymentView => ({ id: p.id, tenantId: p.tenantId, invoiceId: p.invoiceId, method: p.method as PaymentView["method"], ref: p.ref, amount: Number(p.amount), toCredit: Number(p.toCredit), reverses: p.reverses, note: p.note, by: p.byName, at: p.at.toISOString() });
export const claimView = (c: Row<"paymentAttempt">): ClaimView => ({ id: c.id, tenantId: c.tenantId, invoiceId: c.invoiceId, method: c.method, ref: c.ref ?? "", amount: Number(c.amount), note: c.note, status: c.status as ClaimView["status"], by: c.byName, at: c.createdAt.toISOString(), reason: c.reason });
export const creditView = (c: Row<"billingCreditEntry">): CreditView => ({ id: c.id, reason: c.reason as CreditView["reason"], delta: Number(c.delta), note: c.note, at: c.at.toISOString(), by: c.byName });
export const senderView = (s: Row<"smsSenderName">): SenderNameView => ({ tenantId: s.tenantId, name: s.name, status: s.status as SenderNameView["status"], providerId: s.providerId, reason: s.reason, requestedAt: s.requestedAt.toISOString(), decidedAt: iso(s.decidedAt) });
export const couponView = (c: Row<"platformCoupon">, redeemed: number): CouponView => ({ id: c.id, code: c.code, kind: c.kind as CouponView["kind"], value: Number(c.value), planIds: c.planIds, cycles: c.cycles, maxRedemptions: c.maxRedemptions, redeemed, startsAt: c.startsAt.toISOString(), endsAt: iso(c.endsAt), active: c.active });
