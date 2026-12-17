import type pg from "pg";

/**
 * The shop as the web app's demo keeps it, read straight from the tables. The demo's report code can then build the same
 * reports from the same facts, which shows that the SQL in modules/reports and the demo agree.
 */
export async function asDemo(admin: pg.Client, tenantId: string, settings: Record<string, { value: object }>): Promise<any> {
  const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  const numeric = /^-?\d+(\.\d+)?$/, texts = new Set(["phone", "sku", "name", "tax_id", "trx_id", "invoice_no", "number", "bin", "serial", "batch_no", "code", "vat_invoice_no"]);
  const all = async (table: string, order = "id") => {
    const r = await admin.query(`select * from ${table} where tenant_id = $1 order by ${order}`, [tenantId]);
    return r.rows.map((row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([k, v]) => [camel(k), v instanceof Date ? v.toISOString() : typeof v === "string" && numeric.test(v) && !texts.has(k) ? Number(v) : v]))) as any[];
  };
  const day = async (table: string, column: string) => new Map((await admin.query(`select id, to_char(${column}, 'YYYY-MM-DD') as d from ${table} where tenant_id = $1`, [tenantId])).rows.map((r) => [r.id as string, r.d as string | null]));
  const [products, categories, brands, levels, movements, serials, batches, sales, saleLines, pays, returns, returnLines, customers, balances, addresses, suppliers, payables, grns, grnLines, transfers, transferLines, khata, supplierEntries, cards, cardTxns, loyalty, sessions, moves, expenseCategories, expenses, debitNotes, orders, shipments, payouts, payoutLines, branches, registers] = [
    await all("products"), await all("categories"), await all("brands"), await all("stock_levels", "product_id"), await all("stock_movements"), await all("serials"), await all("batches"), await all("sales"), await all("sale_lines", "sale_id, pos"), await all("sale_payments"), await all("returns"),
    await all("return_lines", "return_id, pos"), await all("customers"), await all("customer_balances", "customer_id"), await all("customer_addresses"), await all("suppliers"), await all("supplier_balances", "supplier_id"), await all("grns"), await all("grn_lines", "grn_id, pos"), await all("transfers"), await all("transfer_lines", "transfer_id, pos"),
    await all("khata_entries"), await all("supplier_entries"), await all("gift_cards"), await all("gift_card_txns"), await all("loyalty_txns"), await all("register_sessions"), await all("cash_movements"), await all("expense_categories"), await all("expenses"), await all("debit_notes"), await all("orders"), await all("shipments"), await all("courier_payouts"), await all("courier_payout_lines", "payout_id, pos"), await all("branches"), await all("registers"),
  ];
  const expiry = await day("batches", "expiry_date"), invoiced = await day("grns", "vat_invoice_date");
  const of = (xs: any[], key: string, id: string) => xs.filter((x) => x[key] === id);
  const reversed = (xs: any[]) => xs.map((e) => ({ ...e, reversedBy: xs.find((x) => x.reverses === e.id)?.id ?? null }));
  const { business: b, tax: t, payments: p, loyalty: l, khata: k, selling: c } = Object.fromEntries(Object.entries(settings).map(([key, v]) => [key, v.value])) as Record<string, any>;
  const person = new Map<string, string>([...sales.map((x) => [x.cashierId, x.cashierName] as const), ...movements.map((x) => [x.byId, x.byName] as const)]);
  const db = {
    tenantId, branchIds: branches.map((x) => x.id), products, categories, brands, levels: Object.fromEntries(levels.map((x) => [`${x.productId}|${x.branchId}`, x])),
    movements: movements.map((m) => ({ ...m, by: m.byId })), serials, batches: batches.map((x) => ({ ...x, expiryDate: expiry.get(x.id) })),
    sales: sales.map((s) => ({
      ...s, createdAt: s.soldAt, lines: of(saleLines, "saleId", s.id).map((x) => ({ ...x, costSnapshot: x.cost })), payments: of(pays, "saleId", s.id).filter((x) => x.kind === "payment"),
    })),
    returns: returns.map((r) => ({ ...r, by: r.byId, lines: of(returnLines, "returnId", r.id), refunds: of(pays, "returnId", r.id).map((x) => ({ ...x, amount: Math.abs(x.amount) })) })),
    customers: customers.map((x) => { const bal = balances.find((y) => y.customerId === x.id); return { ...x, due: bal?.due ?? 0, loyaltyPoints: bal?.points ?? 0, addresses: of(addresses, "customerId", x.id) }; }),
    suppliers: suppliers.map((x) => ({ ...x, payable: payables.find((y) => y.supplierId === x.id)?.payable ?? 0 })),
    grns: grns.map((g) => ({ ...g, lines: of(grnLines, "grnId", g.id), vatInvoice: g.vatInvoiceNo ? { no: g.vatInvoiceNo, date: invoiced.get(g.id), vat: g.vatAmount, paidByBank: g.vatPaidByBank } : null })),
    transfers: transfers.map((x) => ({ ...x, lines: of(transferLines, "transferId", x.id) })), khata: reversed(khata), supplierEntries: reversed(supplierEntries), giftCards: cards, giftCardTxns: cardTxns, loyaltyTxns: loyalty,
    sessions, cashMovements: moves, expenseCategories, expenses: expenses.map((e) => ({ ...e, fromDrawer: !!e.sessionId })), debitNotes, turnoverBefore: {},
    orders: orders.map((o) => {
      const s = shipments.find((x) => x.orderId === o.id && !["booking", "unsure", "failed", "cancelled"].includes(x.status));
      return { ...o, shipment: s && { ...s, charge: s.courierFee ?? s.charge, events: s.deliveredAt ? [{ status: "delivered", at: s.deliveredAt }] : [] } };
    }),
    payouts: payouts.map((x) => ({ ...x, receivedAt: x.at, lines: of(payoutLines, "payoutId", x.id) })),
    settings: { ...b, ...t, ...p, ...l, ...k, ...c, cashierDiscountCapPct: 5 },
  };
  const name = (xs: any[], field: string) => (id: string) => xs.find((x) => x.id === id)?.[field] ?? "";
  return { db, names: { branch: name(branches, "nameEn"), register: name(registers, "name"), staff: (id: string) => person.get(id) ?? "" } };
}
