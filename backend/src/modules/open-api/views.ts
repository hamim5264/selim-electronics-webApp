import type { OpenCustomer, OpenOrder, OpenProduct, OpenSale } from "@devengine/contracts/open-data";
import type { Tx } from "../../db/tenant-db.js";

/** What other software sees of a shop's records: stable names, no cost, no profit, no notes about people. */
const iso = (d: Date) => d.toISOString();
type Page = { orderBy?: object | object[]; take?: number };

export const PRODUCTS = { kind: { not: "variant_parent" } } as const;
export async function openProducts(tx: Tx, where: object, page: Page = {}): Promise<OpenProduct[]> {
  const rows = await tx.product.findMany({ where: { AND: [PRODUCTS, where] }, include: { category: { select: { nameEn: true } }, brand: { select: { name: true } }, unit: { select: { name: true } } }, ...page });
  return rows.map((p) => ({
    id: p.id, name: p.nameEn, nameBn: p.nameBn, sku: p.sku, barcode: p.barcode, kind: p.kind, parentId: p.parentId, attributes: (p.attributes as Record<string, string> | null) ?? null, category: p.category?.nameEn ?? null, brand: p.brand?.name ?? null, unit: p.unit.name,
    price: Number(p.price), mrp: p.mrp === null ? null : Number(p.mrp), vatRate: Number(p.vatRate), priceIncludesVat: p.priceIncludesVat, active: !p.archivedAt, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt),
  }));
}

export async function openCustomers(tx: Tx, where: object, page: Page = {}): Promise<OpenCustomer[]> {
  const rows = await tx.customer.findMany({ where, include: { balance: true }, ...page });
  return rows.map((c) => ({ id: c.id, name: c.nameEn, nameBn: c.nameBn, phone: c.phone, email: c.email, due: Number(c.balance?.due ?? 0), active: !c.archivedAt, createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt) }));
}

export async function openOrders(tx: Tx, where: object, page: Page = {}): Promise<OpenOrder[]> {
  const rows = await tx.order.findMany({ where, include: { lines: { orderBy: { pos: "asc" } }, shipments: { orderBy: { id: "desc" }, take: 1, select: { courier: true, trackingCode: true } } }, ...page });
  return rows.map((o) => ({
    id: o.id, orderNo: o.orderNo, status: o.status as OpenOrder["status"], source: o.source as OpenOrder["source"], branchId: o.branchId, customerId: o.customerId, shipTo: { name: o.name, phone: o.phone, district: o.district, upazila: o.upazila, area: o.area, line: o.line },
    items: o.lines.map((l) => ({ productId: l.productId, name: l.name, qty: Number(l.qty), unitPrice: Number(l.unitPrice), total: Number(l.total) })), subtotal: Number(o.subtotal), discount: Number(o.discount), deliveryCharge: Number(o.deliveryCharge), total: Number(o.total), cod: Number(o.codAmount),
    courier: o.shipments[0]?.courier ?? null, trackingCode: o.shipments[0]?.trackingCode ?? null, notes: o.notes, tags: o.tags, createdAt: iso(o.createdAt), updatedAt: iso(o.updatedAt),
  }));
}

export async function openSales(tx: Tx, where: object, page: Page = {}): Promise<OpenSale[]> {
  const rows = await tx.sale.findMany({ where, include: { lines: { orderBy: { pos: "asc" } }, payments: { where: { kind: "payment" }, orderBy: { id: "asc" } } }, ...page });
  return rows.map((s) => ({
    id: s.id, invoiceNo: s.invoiceNo, status: s.status as OpenSale["status"], branchId: s.branchId, customerId: s.customerId, orderId: s.orderId,
    lines: s.lines.map((l) => ({ productId: l.productId, name: l.name, qty: Number(l.qty), unitPrice: Number(l.unitPrice), discount: Number(l.discount + l.cartDiscount + l.promoDiscount), vat: Number(l.vatAmount), total: Number(l.total) })),
    subtotal: Number(s.subtotal), discount: Number(s.discountTotal), vat: Number(s.vatTotal), total: Number(s.total), payments: s.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })), soldAt: iso(s.soldAt),
  }));
}
