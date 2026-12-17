import { newId } from "../../src/common/ids.js";

/**
 * One valid row per shop table, for the isolation suite (test/isolation.spec.ts).
 * Every table with a tenant_id column MUST have a factory here: the suite fails when one
 * is missing, so a new table can't skip the isolation checks.
 * `before` holds parent rows the suite inserts as admin first (e.g. the user of a membership);
 * `sql`/`params` is the INSERT for the table itself.
 */
export type Stmt = { sql: string; params: unknown[] };
export type RowFactory = (tenantId: string) => Stmt & { before?: Stmt[] };

const user = (): { id: string; stmt: Stmt } => {
  const id = newId();
  return {
    id,
    stmt: {
      sql: "insert into users (id, phone, name, password_hash) values ($1, $2, $3, $4)",
      params: [id, `+8801${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`, "Test user", "x"],
    },
  };
};

const ticket = (tenantId: string): { id: string; stmt: Stmt } => {
  const id = newId();
  return {
    id,
    stmt: { sql: "insert into support_tickets (id, tenant_id, subject, category, opened_by, sla_due_at) values ($1, $2, 'Test', 'technical', $3, now())", params: [id, tenantId, newId()] },
  };
};

/** Parent rows for catalogue and stock tables. Each call makes new ones, so unique keys never clash. */
const parents = (tenantId: string) => {
  const id = { branch: newId(), branch2: newId(), unit: newId(), product: newId(), product2: newId(), supplier: newId() };
  const code = () => newId().slice(-10);
  const product = (pid: string): Stmt => ({
    sql: `insert into products (id, tenant_id, kind, name_en, sku, unit_id, track_stock, price_includes_vat, cost, price, online_slug, search_text)
          values ($1, $2, 'standard', 'Test product', $3, $4, true, true, 100, 150, $5, 'test product')`,
    params: [pid, tenantId, `SKU-${code()}`, id.unit, `p-${code()}`],
  });
  const branch = (bid: string): Stmt => ({ sql: "insert into branches (id, tenant_id, code, name_en) values ($1, $2, $3, 'Test')", params: [bid, tenantId, `B${code()}`] });
  return {
    ...id,
    branches: [branch(id.branch), branch(id.branch2)],
    units: [{ sql: "insert into units (id, tenant_id, name, name_bn) values ($1, $2, $3, 'x')", params: [id.unit, tenantId, `u-${code()}`] }] as Stmt[],
    products: [product(id.product), product(id.product2)],
    suppliers: [{ sql: "insert into suppliers (id, tenant_id, name, phone) values ($1, $2, 'Test supplier', '01700000000')", params: [id.supplier, tenantId] }] as Stmt[],
  };
};
type Parents = ReturnType<typeof parents>;
const dataImport = (t: string, id = newId()): Stmt => ({ sql: "insert into data_imports (id, tenant_id, kind, file_name, status, total, created_by, created_by_name) values ($1, $2, 'customers', 'x.xlsx', 'done', 1, $3, 'Test')", params: [id, t, newId()] });
const endpoint = (t: string, id = newId()): Stmt => ({ sql: "insert into webhook_endpoints (id, tenant_id, url, events) values ($1, $2, 'https://example.com', '{}')", params: [id, t] });
const customer = (t: string, id = newId()): Stmt => ({ sql: "insert into customers (id, tenant_id, name_en, phone, search_text) values ($1, $2, 'Test', $3, 'test')", params: [id, t, newId()] });
const withCustomer = (make: (t: string, customerId: string) => Stmt): RowFactory => (t) => {
  const id = newId();
  return { before: [customer(t, id)], ...make(t, id) };
};
const campaign = (t: string, id = newId()): Stmt => ({ sql: "insert into sms_campaigns (id, tenant_id, name, audience, body, status, send_at, people, parts, by_name) values ($1, $2, 'Test', '{}', 'Hello', 'done', now(), 1, 1, 'Test')", params: [id, t] });
const promotion = (t: string, id = newId()): Stmt => ({ sql: "insert into promotions (id, tenant_id, name, type, rule, starts_at) values ($1, $2, 'Test', 'percent_off', '{}', now())", params: [id, t] });
const giftCard = (t: string, id = newId()): Stmt => ({ sql: "insert into gift_cards (id, tenant_id, code, kind, initial, by_name) values ($1, $2, $3, 'gift', 100, 'Test')", params: [id, t, newId()] });
const expenseCategory = (t: string, id = newId()): Stmt => ({ sql: "insert into expense_categories (id, tenant_id, name_en, name_bn) values ($1, $2, $3, 'x')", params: [id, t, newId()] });
const supplierReturn = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into supplier_returns (id, tenant_id, number, supplier_id, branch_id, total, reason, by_name) values ($1, $2, $3, $4, $5, 100, 'Test', 'Test')", params: [id, t, no(), p.supplier, p.branch],
});
const no = () => `T-${newId()}`;
const purchaseOrder = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into purchase_orders (id, tenant_id, number, supplier_id, branch_id, by_id, by_name) values ($1, $2, $3, $4, $5, $6, 'Test')", params: [id, t, no(), p.supplier, p.branch, newId()],
});
const grn = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into grns (id, tenant_id, number, supplier_id, branch_id, total, by_id, by_name) values ($1, $2, $3, $4, $5, 100, $6, 'Test')", params: [id, t, no(), p.supplier, p.branch, newId()],
});
const transfer = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into transfers (id, tenant_id, number, from_branch_id, to_branch_id, by_id, by_name) values ($1, $2, $3, $4, $5, $6, 'Test')", params: [id, t, no(), p.branch, p.branch2, newId()],
});
const stockCount = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into stock_counts (id, tenant_id, number, branch_id, scope_kind, scope_label, by_id, by_name) values ($1, $2, $3, $4, 'all', 'All', $5, 'Test')", params: [id, t, no(), p.branch, newId()],
});
const priceList = (t: string, id = newId()): Stmt => ({ sql: "insert into price_lists (id, tenant_id, name, name_bn, kind) values ($1, $2, 'Test', 'Test', 'wholesale')", params: [id, t] });
const serviceJob = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into service_jobs (id, tenant_id, number, kind, branch_id, device, problem, search_text, by_id, by_name) values ($1, $2, $3, 'repair', $4, 'Test', 'Test', 'test', $5, 'Test')", params: [id, t, no(), p.branch, newId()],
});
const kistiPlan = (t: string, p: Parents, id = newId(), c = newId()): Stmt & { before: Stmt[] } => {
  const r = newId(), s = newId();
  return {
    before: [register(t, p, r), sale(t, p, r, s), customer(t, c)],
    sql: "insert into kisti_plans (id, tenant_id, number, customer_id, sale_id, branch_id, principal, every, count, by_id, by_name) values ($1, $2, $3, $4, $5, $6, 100, 'month', 1, $7, 'Test')", params: [id, t, no(), c, s, p.branch, newId()],
  };
};
/** A table whose parents are branches, a unit, two products and a supplier. */
const withParents = (make: (t: string, p: Parents) => Stmt & { before?: Stmt[] }): RowFactory => (t) => {
  const p = parents(t);
  const { before = [], sql, params } = make(t, p);
  return { before: [...p.branches, ...p.units, ...p.products, ...p.suppliers, ...before], sql, params };
};

const register = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into registers (id, tenant_id, branch_id, no, name) values ($1, $2, $3, $4, 'Test')", params: [id, t, p.branch, Math.floor(Math.random() * 1e9)],
});
const session = (t: string, p: Parents, registerId: string, id = newId()): Stmt => ({
  sql: `insert into register_sessions (id, tenant_id, number, register_id, branch_id, opened_by_id, opened_by_name, "float") values ($1, $2, $3, $4, $5, $6, 'Test', 100)`, params: [id, t, no(), registerId, p.branch, newId()],
});
const sale = (t: string, p: Parents, registerId: string, id = newId()): Stmt => ({
  sql: `insert into sales (id, tenant_id, invoice_no, branch_id, register_id, cashier_id, cashier_name, subtotal, discount_total, sd_total, vat_total, rounding, total, sold_at)
        values ($1, $2, $3, $4, $5, $6, 'Test', 100, 0, 0, 0, 0, 100, now())`,
  params: [id, t, no(), p.branch, registerId, newId()],
});
const saleReturn = (t: string, p: Parents, saleId: string, id = newId()): Stmt => ({
  sql: "insert into returns (id, tenant_id, number, sale_id, branch_id, total, reason, by_id, by_name) values ($1, $2, $3, $4, $5, 100, 'test', $6, 'Test')", params: [id, t, no(), saleId, p.branch, newId()],
});
const order = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: `insert into orders (id, tenant_id, order_no, source, name, phone, division, district, upazila, line, subtotal, discount, vat_total, sd_total, rounding, delivery_charge, total, weight_kg, cod_amount, status, branch_id, track_token, search_text, by_name)
        values ($1, $2, $3, 'phone', 'Test', '01700000000', 'Dhaka', 'Dhaka', 'Mirpur', 'Road 1', 100, 0, 0, 0, 0, 0, 100, 1, 100, 'new', $4, $5, 'test', 'Test')`,
  params: [id, t, no(), p.branch, newId()],
});
const shipment = (t: string, orderId: string, id = newId()): Stmt => ({
  sql: `insert into shipments (id, tenant_id, order_id, courier, consignment_id, area, area_text, weight_kg, charge, cod_fee, cod_amount, status, by_id, by_name) values ($1, $2, $3, 'manual', $5, '{}', '', 1, 0, 0, 100, 'booked', $4, 'Test')`,
  params: [id, t, orderId, newId(), no()],
});
const payout = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into courier_payouts (id, tenant_id, number, courier, ref, amount, difference, branch_id, method, by_id, by_name) values ($1, $2, $3, 'manual', $3, 100, 0, $4, 'bank', $5, 'Test')", params: [id, t, no(), p.branch, newId()],
});
/** A table that hangs under an order. */
const withOrder = (make: (t: string, p: Parents, orderId: string) => Stmt & { before?: Stmt[] }): RowFactory =>
  withParents((t, p) => {
    const o = newId(), { before = [], sql, params } = make(t, p, o);
    return { before: [order(t, p, o), ...before], sql, params };
  });

const storeCustomer = (tenantId: string, id: string = newId()): Stmt => ({ sql: "insert into store_customers (id, tenant_id, phone) values ($1, $2, $3)", params: [id, tenantId, newId()] });
const withStoreCustomer = (make: (tenantId: string, customer: string) => Stmt): RowFactory => (t) => {
  const c = newId();
  return { before: [storeCustomer(t, c)], ...make(t, c) };
};

/** A parent row made for a member's row, so both statements name the same one. */
const PARENT_OF = new Map<string, string>();
const memberRow = (t: string, m: string): Stmt[] => {
  const u = user();
  return [u.stmt, { sql: "insert into tenant_members (id, tenant_id, user_id, role_id) values ($1, $2, $3, 'role_cashier')", params: [m, t, u.id] }];
};
const withMember = (make: (t: string, memberId: string) => Stmt, more: (t: string, memberId: string) => Stmt[] = () => []): RowFactory => (t) => {
  const m = newId(), before = [...memberRow(t, m), ...more(t, m)];
  return { before, ...make(t, m) };
};
const invoice = (t: string, id = newId()): Stmt => ({
  sql: `insert into platform_invoices (id, tenant_id, number, kind, cycle, period_start, period_end, lines, subtotal, discount, vat_pct, vat, total, effect, issuer, billed_to, due_at)
        values ($1, $2, $3, 'addon', 'month', now(), now(), '[]', 100, 0, 0, 0, 100, '{}', '{}', '{}', now())`,
  params: [id, t, newId()],
});
const payrollRun = (t: string, id = newId()): Stmt => ({ sql: "insert into payroll_runs (id, tenant_id, number, month, by_name) values ($1, $2, $3, (2000 + floor(random() * 7000))::int || '-01', 'Test')", params: [id, t, newId()] });
const notice = (t: string, id = newId()): Stmt => ({ sql: "insert into notices (id, tenant_id, key, kind, title, title_bn, body, body_bn, link) values ($1, $2, $3, 'void', 'x', 'x', 'x', 'x', 'x')", params: [id, t, newId()] });
const advance = (t: string) => {
  const p = parents(t), c = newId(), e = newId(), m = newId(), id = newId();
  return {
    id, before: [...p.branches, expenseCategory(t, c), { sql: "insert into expenses (id, tenant_id, number, branch_id, category_id, amount, method, by_name) values ($1, $2, $3, $4, $5, 100, 'cash', 'Test')", params: [e, t, newId(), p.branch, c] }, ...memberRow(t, m)] as Stmt[],
    row: { sql: "insert into salary_advances (id, tenant_id, member_id, amount, per_month, expense_id, by_id, by_name) values ($1, $2, $3, 100, 50, $4, $5, 'Test')", params: [id, t, m, e, newId()] } as Stmt,
  };
};

export const TENANT_ROW_FACTORIES: Record<string, RowFactory> = {
  branches: (tenantId) => ({
    sql: "insert into branches (id, tenant_id, code, name_en) values ($1, $2, $3, $4)",
    params: [newId(), tenantId, `B${newId().slice(-6)}`, "Test branch"],
  }),
  tenant_members: (tenantId) => {
    const u = user();
    return {
      before: [u.stmt],
      sql: "insert into tenant_members (id, tenant_id, user_id, role_id) values ($1, $2, $3, 'role_cashier')",
      params: [newId(), tenantId, u.id],
    };
  },
  tenant_addons: (tenantId) => ({
    sql: "insert into tenant_addons (id, tenant_id, addon_id, qty) values ($1, $2, 'ad_staff', 1)",
    params: [newId(), tenantId],
  }),
  tenant_overrides: (tenantId) => ({
    sql: "insert into tenant_overrides (id, tenant_id, kind, key, value, reason, created_by) values ($1, $2, 'feature', 'promo.coupons', 'true', 'test', 'test')",
    params: [newId(), tenantId],
  }),
  tenant_usage: (tenantId) => ({
    sql: "insert into tenant_usage (tenant_id, key, used) values ($1, $2, 1)",
    params: [tenantId, `limit.test_${newId().slice(-8)}`],
  }),
  subscription_events: (tenantId) => ({
    sql: "insert into subscription_events (id, tenant_id, to_status, reason, actor) values ($1, $2, 'active', 'test', 'test')",
    params: [newId(), tenantId],
  }),
  audit_log: (tenantId) => ({
    sql: "insert into audit_log (id, tenant_id, actor_kind, action) values ($1, $2, 'system', 'test')",
    params: [newId(), tenantId],
  }),
  idempotency_keys: (tenantId) => ({
    sql: "insert into idempotency_keys (id, tenant_id, key, method, path, request_hash, expires_at) values ($1, $2, $3, 'POST', '/test', 'hash', now() + interval '1 day')",
    params: [newId(), tenantId, `k-${newId()}`],
  }),
  devices: (tenantId) => {
    const u = user();
    return {
      before: [u.stmt],
      sql: "insert into devices (id, tenant_id, name, token_hash, created_by) values ($1, $2, 'Test till', $3, $4)",
      params: [newId(), tenantId, `h-${newId()}`, u.id],
    };
  },
  support_sessions: (tenantId) => ({
    sql: "insert into support_sessions (id, tenant_id, staff_id, staff_name, reason) values ($1, $2, $3, 'Support', 'test')",
    params: [newId(), tenantId, newId()],
  }),
  support_tickets: (tenantId) => ticket(tenantId).stmt,
  support_messages: (tenantId) => {
    const t = ticket(tenantId);
    return {
      before: [t.stmt],
      sql: "insert into support_messages (id, tenant_id, ticket_id, kind, author_id, author_name, body) values ($1, $2, $3, 'shop', $4, 'Test', 'Hello')",
      params: [newId(), tenantId, t.id, newId()],
    };
  },
  doc_sequences: (tenantId) => ({
    sql: "insert into doc_sequences (tenant_id, doc, year) values ($1, $2, 2026)",
    params: [tenantId, `T${newId().slice(-8)}`],
  }),

  // ── catalogue and stock (H2) ──
  categories: (t) => ({ sql: "insert into categories (id, tenant_id, name_en, name_bn) values ($1, $2, $3, 'x')", params: [newId(), t, `c-${newId()}`] }),
  brands: (t) => ({ sql: "insert into brands (id, tenant_id, name) values ($1, $2, $3)", params: [newId(), t, `b-${newId()}`] }),
  units: (t) => parents(t).units[0],
  unit_conversions: (t) => {
    const a = parents(t), b = parents(t);
    return { before: [a.units[0], b.units[0]], sql: "insert into unit_conversions (tenant_id, unit_id, to_unit_id, factor) values ($1, $2, $3, 12)", params: [t, a.unit, b.unit] };
  },
  files: (t) => ({ sql: "insert into files (id, tenant_id, kind, key, mime, size, created_by) values ($1, $2, 'product_image', $3, 'image/png', 10, $4)", params: [newId(), t, `k/${newId()}`, newId()] }),
  products: (t) => {
    const p = parents(t);
    return { before: p.units, ...p.products[0] };
  },
  price_lists: (t) => priceList(t),
  price_list_items: withParents((t, p) => {
    const id = newId();
    return { before: [priceList(t, id)], sql: "insert into price_list_items (tenant_id, price_list_id, product_id, price) values ($1, $2, $3, 100)", params: [t, id, p.product] };
  }),
  bundle_items: withParents((t, p) => ({ sql: "insert into bundle_items (tenant_id, bundle_id, product_id, qty) values ($1, $2, $3, 2)", params: [t, p.product, p.product2] })),
  import_jobs: (t) => ({
    sql: "insert into import_jobs (id, tenant_id, file_name, branch_id, price_includes_vat, rows, total, created_by, created_by_name) values ($1, $2, 'a.csv', $3, true, '[]', 0, $4, 'Test')",
    params: [newId(), t, newId(), newId()],
  }),
  stock_levels: withParents((t, p) => ({ sql: "insert into stock_levels (tenant_id, product_id, branch_id, on_hand, avg_cost) values ($1, $2, $3, 5, 100)", params: [t, p.product, p.branch] })),
  stock_movements: withParents((t, p) => ({
    sql: "insert into stock_movements (id, tenant_id, product_id, branch_id, qty, reason, ref_type, ref_id, unit_cost, by_id, by_name) values ($1, $2, $3, $4, 5, 'opening', 'opening', $3, 100, $5, 'Test')",
    params: [newId(), t, p.product, p.branch, newId()],
  })),
  serials: withParents((t, p) => ({ sql: "insert into serials (id, tenant_id, product_id, branch_id, serial) values ($1, $2, $3, $4, $5)", params: [newId(), t, p.product, p.branch, newId()] })),
  batches: withParents((t, p) => ({ sql: "insert into batches (id, tenant_id, product_id, branch_id, batch_no, expiry_date) values ($1, $2, $3, $4, $5, '2030-01-01')", params: [newId(), t, p.product, p.branch, newId()] })),
  stock_adjustments: withParents((t, p) => ({ sql: "insert into stock_adjustments (id, tenant_id, number, branch_id, reason, by_id, by_name) values ($1, $2, $3, $4, 'found', $5, 'Test')", params: [newId(), t, no(), p.branch, newId()] })),
  transfers: withParents((t, p) => transfer(t, p)),
  transfer_lines: withParents((t, p) => {
    const id = newId();
    return { before: [transfer(t, p, id)], sql: "insert into transfer_lines (tenant_id, transfer_id, pos, product_id, qty) values ($1, $2, 0, $3, 1)", params: [t, id, p.product] };
  }),
  stock_counts: withParents((t, p) => stockCount(t, p)),
  stock_count_lines: withParents((t, p) => {
    const id = newId();
    return { before: [stockCount(t, p, id)], sql: "insert into stock_count_lines (tenant_id, count_id, product_id, pos, expected) values ($1, $2, $3, 0, 5)", params: [t, id, p.product] };
  }),
  suppliers: (t) => parents(t).suppliers[0],
  purchase_orders: withParents((t, p) => purchaseOrder(t, p)),
  po_lines: withParents((t, p) => {
    const id = newId();
    return { before: [purchaseOrder(t, p, id)], sql: "insert into po_lines (tenant_id, po_id, pos, product_id, qty, cost) values ($1, $2, 0, $3, 1, 100)", params: [t, id, p.product] };
  }),
  grns: withParents((t, p) => grn(t, p)),
  grn_lines: withParents((t, p) => {
    const id = newId();
    return { before: [grn(t, p, id)], sql: "insert into grn_lines (tenant_id, grn_id, pos, product_id, qty, cost, landed_cost) values ($1, $2, 0, $3, 1, 100, 100)", params: [t, id, p.product] };
  }),

  // ── sales and the till (H3) ──
  registers: withParents((t, p) => register(t, p)),
  tenant_settings: (t) => ({ sql: "insert into tenant_settings (tenant_id, section, value, updated_by) values ($1, $2, '{}', $3)", params: [t, `s-${newId()}`, newId()] }),
  customers: (t) => customer(t),
  register_sessions: withParents((t, p) => {
    const r = newId();
    return { before: [register(t, p, r)], ...session(t, p, r) };
  }),
  cash_movements: withParents((t, p) => {
    const r = newId(), s = newId();
    return { before: [register(t, p, r), session(t, p, r, s)], sql: "insert into cash_movements (id, tenant_id, session_id, kind, reason, amount, by_id, by_name) values ($1, $2, $3, 'cash_in', 'other', 100, $4, 'Test')", params: [newId(), t, s, newId()] };
  }),
  sales: withParents((t, p) => {
    const r = newId();
    return { before: [register(t, p, r)], ...sale(t, p, r) };
  }),
  sale_lines: withParents((t, p) => {
    const r = newId(), s = newId();
    return {
      before: [register(t, p, r), sale(t, p, r, s)],
      sql: `insert into sale_lines (tenant_id, sale_id, pos, product_id, name, unit_id, qty, unit_price, discount, cart_discount, vat_rate, vat_amount, sd_amount, total, cost) values ($1, $2, 0, $3, 'Test', $4, 1, 100, 0, 0, 0, 0, 0, 100, 50)`,
      params: [t, s, p.product, p.unit],
    };
  }),
  sale_payments: withParents((t, p) => {
    const r = newId(), s = newId();
    return { before: [register(t, p, r), sale(t, p, r, s)], sql: "insert into sale_payments (id, tenant_id, sale_id, kind, method, amount) values ($1, $2, $3, 'payment', 'cash', 100)", params: [newId(), t, s] };
  }),
  returns: withParents((t, p) => {
    const r = newId(), s = newId();
    return { before: [register(t, p, r), sale(t, p, r, s)], ...saleReturn(t, p, s) };
  }),
  return_lines: withParents((t, p) => {
    const r = newId(), s = newId(), ret = newId();
    return {
      before: [register(t, p, r), sale(t, p, r, s), saleReturn(t, p, s, ret)],
      sql: "insert into return_lines (tenant_id, return_id, pos, sale_line, product_id, qty, amount, restock) values ($1, $2, 0, 0, $3, 1, 100, true)", params: [t, ret, p.product],
    };
  }),

  // ── money and customers (H4) ──
  customer_groups: (t) => ({ sql: "insert into customer_groups (id, tenant_id, name, name_bn) values ($1, $2, $3, 'x')", params: [newId(), t, newId()] }),
  customer_addresses: withCustomer((t, c) => ({ sql: "insert into customer_addresses (id, tenant_id, customer_id, label, line) values ($1, $2, $3, 'Home', 'Road 1')", params: [newId(), t, c] })),
  customer_balances: withCustomer((t, c) => ({ sql: "insert into customer_balances (tenant_id, customer_id, due, points) values ($1, $2, 0, 0)", params: [t, c] })),
  khata_entries: withCustomer((t, c) => ({ sql: "insert into khata_entries (id, tenant_id, customer_id, kind, amount, ref_type, by_name) values ($1, $2, $3, 'gave', 100, 'manual', 'Test')", params: [newId(), t, c] })),
  reminders: withCustomer((t, c) => ({ sql: "insert into reminders (id, tenant_id, customer_id, channel, every_days, next_at, by_name) values ($1, $2, $3, 'sms', 7, now(), 'Test')", params: [newId(), t, c] })),
  messages: (t) => ({ sql: `insert into messages (id, tenant_id, channel, "to", kind, body, segments, status, send_at, by_name) values ($1, $2, 'sms', '01700000000', 'receipt', 'Hi', 1, 'sent', now(), 'Test')`, params: [newId(), t] }),
  share_links: withCustomer((t, c) => ({ sql: "insert into share_links (tenant_id, token, customer_id, expires_at, by_name) values ($1, $2, $3, now(), 'Test')", params: [t, newId(), c] })),
  supplier_entries: withParents((t, p) => ({ sql: "insert into supplier_entries (id, tenant_id, supplier_id, kind, amount, by_name) values ($1, $2, $3, 'opening', 100, 'Test')", params: [newId(), t, p.supplier] })),
  supplier_balances: withParents((t, p) => ({ sql: "insert into supplier_balances (tenant_id, supplier_id, payable) values ($1, $2, 0)", params: [t, p.supplier] })),
  supplier_returns: withParents((t, p) => supplierReturn(t, p)),
  supplier_return_lines: withParents((t, p) => {
    const id = newId();
    return { before: [supplierReturn(t, p, id)], sql: "insert into supplier_return_lines (tenant_id, return_id, pos, product_id, qty, cost) values ($1, $2, 0, $3, 1, 100)", params: [t, id, p.product] };
  }),
  promotions: (t) => promotion(t),
  promotion_redemptions: withParents((t, p) => {
    const r = newId(), s = newId(), promo = newId();
    return { before: [register(t, p, r), sale(t, p, r, s), promotion(t, promo)], sql: "insert into promotion_redemptions (tenant_id, promotion_id, sale_id, amount) values ($1, $2, $3, 100)", params: [t, promo, s] };
  }),
  gift_cards: (t) => giftCard(t),
  gift_card_txns: (t) => {
    const id = newId();
    return { before: [giftCard(t, id)], sql: "insert into gift_card_txns (id, tenant_id, card_id, kind, amount, by_name) values ($1, $2, $3, 'issue', 100, 'Test')", params: [newId(), t, id] };
  },
  loyalty_txns: withCustomer((t, c) => ({ sql: "insert into loyalty_txns (id, tenant_id, customer_id, kind, points, by_name) values ($1, $2, $3, 'adjust', 5, 'Test')", params: [newId(), t, c] })),
  expense_categories: (t) => expenseCategory(t),
  expenses: withParents((t, p) => {
    const id = newId();
    return { before: [expenseCategory(t, id)], sql: "insert into expenses (id, tenant_id, number, branch_id, category_id, amount, method, by_name) values ($1, $2, $3, $4, $5, 100, 'cash', 'Test')", params: [newId(), t, no(), p.branch, id] };
  }),
  approvals: (t) => ({ sql: "insert into approvals (id, tenant_id, permission, reason, approver_id, approver_name, requested_by_id, expires_at) values ($1, $2, 'sales.void', '', $3, 'Test', $3, now())", params: [newId(), t, newId()] }),

  // ── orders and delivery (H5) ──
  orders: withParents((t, p) => order(t, p)),
  order_lines: withOrder((t, p, o) => ({
    sql: `insert into order_lines (tenant_id, order_id, pos, product_id, name, unit_id, qty, unit_price, cart_discount, vat_rate, vat_amount, sd_amount, total) values ($1, $2, 0, $3, 'Test', $4, 1, 100, 0, 0, 0, 0, 100)`, params: [t, o, p.product, p.unit],
  })),
  order_events: withOrder((t, _p, o) => ({ sql: `insert into order_events (id, tenant_id, order_id, "to", by_name) values ($1, $2, $3, 'new', 'Test')`, params: [newId(), t, o] })),
  shipments: withOrder((t, _p, o) => shipment(t, o)),
  shipment_events: withOrder((t, _p, o) => {
    const id = newId();
    return { before: [shipment(t, o, id)], sql: "insert into shipment_events (id, tenant_id, shipment_id, status) values ($1, $2, $3, 'booked')", params: [newId(), t, id] };
  }),
  courier_payouts: withParents((t, p) => payout(t, p)),
  courier_payout_lines: withParents((t, p) => {
    const id = newId();
    return { before: [payout(t, p, id)], sql: "insert into courier_payout_lines (tenant_id, payout_id, pos, consignment_id, collected, delivery_fee, cod_fee, return_fee, status) values ($1, $2, 0, 'C1', 100, 0, 0, 0, 'unknown')", params: [t, id] };
  }),
  courier_accounts: (t) => ({ sql: "insert into courier_accounts (id, tenant_id, courier, values, hook_token) values ($1, $2, $3, '{}', $4)", params: [newId(), t, `c-${newId()}`, newId()] }),
  delivery_zones: (t) => ({ sql: "insert into delivery_zones (id, tenant_id, name, name_bn, base_charge, base_kg, per_extra_kg, cod_fee_pct, districts) values ($1, $2, $3, 'x', 100, 1, 10, 1, '{Dhaka}')", params: [newId(), t, newId()] }),
  courier_area_map: (t) => ({ sql: "insert into courier_area_map (tenant_id, courier, sandbox, district, upazila, area) values ($1, $2, false, 'Dhaka', 'Mirpur', '{}')", params: [t, newId()] }),
  shop_blocklist: (t) => ({ sql: "insert into shop_blocklist (tenant_id, phone, reason, by_name) values ($1, $2, 'test', 'Test')", params: [t, newId()] }),
  disputes: withOrder((t, _p, o) => ({ sql: "insert into disputes (id, tenant_id, number, order_id, courier, kind, claimed, charged, note, by_name) values ($1, $2, $3, $4, 'manual', 'weight', 100, 200, 'test', 'Test')", params: [newId(), t, no(), o] })),
  webhook_events: (t) => ({ sql: "insert into webhook_events (id, tenant_id, courier, dedupe, payload) values ($1, $2, 'steadfast', $3, '{}')", params: [newId(), t, newId()] }),
  tenant_secrets: (t) => ({ sql: "insert into tenant_secrets (tenant_id, name, key_version, wrapped_key, data) values ($1, $2, 1, 'x', 'x')", params: [t, newId()] }),

  // ── online store (H6) ──
  storefronts: (t) => ({ sql: "insert into storefronts (tenant_id, settings, menus, draft) values ($1, '{}', '{}', '{}')", params: [t] }),
  theme_versions: (t) => ({ sql: "insert into theme_versions (id, tenant_id, doc, by_name) values ($1, $2, '{}', 'Test')", params: [newId(), t] }),
  store_pages: (t) => ({ sql: "insert into store_pages (id, tenant_id, slug, title, body, published) values ($1, $2, $3, 'Test', '', true)", params: [newId(), t, newId()] }),
  domains: (t) => ({ sql: "insert into domains (tenant_id, hostname, token) values ($1, $2, 'x')", params: [t, `${newId()}.test`] }),
  store_customers: (t) => storeCustomer(t),
  store_sessions: withStoreCustomer((t, c) => ({ sql: "insert into store_sessions (tenant_id, token_hash, store_customer_id, expires_at) values ($1, $2, $3, now())", params: [t, newId(), c] })),
  store_addresses: withStoreCustomer((t, c) => ({ sql: "insert into store_addresses (id, tenant_id, store_customer_id, name, phone, division, district, upazila, line) values ($1, $2, $3, 'A', '01700000000', 'Dhaka', 'Dhaka', 'Mirpur', 'Road 1')", params: [newId(), t, c] })),
  wishlists: withParents((t, p) => {
    const c = newId();
    return { before: [storeCustomer(t, c)], sql: "insert into wishlists (tenant_id, store_customer_id, product_id) values ($1, $2, $3)", params: [t, c, p.product] };
  }),
  payment_gateways: (t) => ({ sql: "insert into payment_gateways (tenant_id, store_id, sandbox, hook_token) values ($1, 'x', true, $2)", params: [t, newId()] }),
  payment_sessions: withOrder((t, _p, o) => ({ sql: "insert into payment_sessions (id, tenant_id, order_id, tran_id, amount) values ($1, $2, $3, $4, 100)", params: [newId(), t, o, newId()] })),
  store_visits: (t) => ({ sql: "insert into store_visits (tenant_id, day, visits) values ($1, current_date + (random() * 10000)::int, 1)", params: [t] }),
  store_status: (t) => ({ sql: "insert into store_status (tenant_id, theme) values ($1, 'bazaar')", params: [t] }),

  // ── settings, staff and HR (H7) ──
  roles: (t) => ({ sql: "insert into roles (id, tenant_id, name, name_bn, permissions) values ($1, $2, $3, 'x', '{}')", params: [newId(), t, newId()] }),
  invitations: (t) => ({ sql: "insert into invitations (id, tenant_id, name, phone, role_id, token_hash, expires_at, by_id, by_name) values ($1, $2, 'Test', $3, 'role_cashier', $4, now(), $5, 'Test')", params: [newId(), t, newId(), newId(), newId()] }),
  staff_pay: withMember((t, m) => ({ sql: "insert into staff_pay (tenant_id, member_id, base_salary) values ($1, $2, 100)", params: [t, m] })),
  attendance_days: withMember((t, m) => ({ sql: "insert into attendance_days (id, tenant_id, member_id, day, status, by_name) values ($1, $2, $3, current_date, 'absent', 'Test')", params: [newId(), t, m] })),
  attendance_corrections: withMember((t, m) => ({ sql: "insert into attendance_corrections (id, tenant_id, member_id, day, by_id, by_name) values ($1, $2, $3, current_date, $4, 'Test')", params: [newId(), t, m, newId()] })),
  leave_requests: withMember((t, m) => ({ sql: "insert into leave_requests (id, tenant_id, member_id, type_id, from_day, to_day, days, reason, by_name) values ($1, $2, $3, 'lt_sick', current_date, current_date, 1, 'x', 'Test')", params: [newId(), t, m] })),
  salary_advances: (t) => { const a = advance(t); return { before: a.before, ...a.row }; },
  advance_repayments: (t) => {
    const a = advance(t), r = newId();
    return { before: [...a.before, a.row, payrollRun(t, r)], sql: "insert into advance_repayments (id, tenant_id, advance_id, run_id, amount) values ($1, $2, $3, $4, 50)", params: [newId(), t, a.id, r] };
  },
  payroll_runs: (t) => payrollRun(t),
  payroll_lines: withMember((t, m) => ({ sql: "insert into payroll_lines (tenant_id, run_id, member_id, gross, net, data) values ($1, $2, $3, 100, 100, '{}')", params: [t, PARENT_OF.get(m)!, m] }), (t, m) => { const r = newId(); PARENT_OF.set(m, r); return [payrollRun(t, r)]; }),
  notices: (t) => notice(t),
  notice_reads: withMember((t, m) => ({ sql: "insert into notice_reads (tenant_id, notice_id, member_id) values ($1, $2, $3)", params: [t, PARENT_OF.get(m)!, m] }), (t, m) => { const n = newId(); PARENT_OF.set(m, n); return [notice(t, n)]; }),
  sms_credit_ledger: (t) => ({ sql: "insert into sms_credit_ledger (id, tenant_id, reason, delta, by_name) values ($1, $2, 'purchase', 10, 'Test')", params: [newId(), t] }),

  // ── DevEngine billing (H8): written in platform mode only, so as a shop even its own row is refused ──
  subscriptions: (t) => ({ sql: "insert into subscriptions (tenant_id) values ($1)", params: [t] }),
  platform_invoices: (t) => invoice(t),
  platform_payments: (t) => ({ sql: "insert into platform_payments (id, tenant_id, method, ref, amount, by_name) values ($1, $2, 'cash', 'x', 100, 'Test')", params: [newId(), t] }),
  billing_credit_ledger: (t) => ({ sql: "insert into billing_credit_ledger (id, tenant_id, reason, delta, by_name) values ($1, $2, 'adjust', 100, 'Test')", params: [newId(), t] }),
  payment_attempts: (t) => { const i = newId(); return { before: [invoice(t, i)], sql: "insert into payment_attempts (id, tenant_id, invoice_id, kind, method, ref, amount, by_name) values ($1, $2, $3, 'claim', 'bkash', 'TRX1', 100, 'Test')", params: [newId(), t, i] }; },
  coupon_redemptions: (t) => {
    const c = newId();
    return { before: [{ sql: "insert into platform_coupons (id, code, kind, value, plan_ids, cycles, max_redemptions, starts_at) values ($1, $2, 'percent', 10, '{}', 1, 10, now())", params: [c, c.toUpperCase()] }], sql: "insert into coupon_redemptions (id, tenant_id, coupon_id, by_name, ended_at) values ($1, $2, $3, 'Test', now())", params: [newId(), t, c] };
  },
  sms_senders: (t) => ({ sql: "insert into sms_senders (tenant_id, name) values ($1, 'Test')", params: [t] }),
  push_tokens: withMember((t, m) => ({ sql: "insert into push_tokens (tenant_id, token_hash, member_id, token, platform) values ($1, $2, $3, 'x', 'web')", params: [t, newId(), m] })),

  shop_activity: (t) => ({ sql: "insert into shop_activity (tenant_id, setup) values ($1, '{}')", params: [t] }),

  // ── reports and VAT (H9) ──
  debit_notes: withParents((t, p) => {
    const r = newId(), s = newId();
    return { before: [register(t, p, r), sale(t, p, r, s)], sql: "insert into debit_notes (id, tenant_id, number, sale_id, amount, vat, reason, by_id, by_name) values ($1, $2, $3, $4, 100, 5, 'Test', $5, 'Test')", params: [newId(), t, no(), s, newId()] };
  }),
  export_jobs: (t) => ({ sql: "insert into export_jobs (id, tenant_id, report, format, params, file_name, by_id, expires_at) values ($1, $2, 'sales-summary', 'csv', '{}', 'x.csv', $3, now())", params: [newId(), t, newId()] }),

  // ── accounts, quotations, challans, targets ──
  money_accounts: (t) => moneyAccount(t),
  account_methods: (t) => { const a = newId(); return { before: [moneyAccount(t, a)], sql: "insert into account_methods (id, tenant_id, account_id, method, from_at) values ($1, $2, $3, $4, now())", params: [newId(), t, a, newId().slice(-12)] }; },
  loans: (t) => ({ sql: "insert into loans (id, tenant_id, number, direction, party, by_id, by_name) values ($1, $2, $3, 'taken', 'Test', $4, 'Test')", params: [newId(), t, no(), newId()] }),
  account_entries: (t) => { const a = newId(), id = newId(); return { before: [moneyAccount(t, a)], sql: "insert into account_entries (id, tenant_id, number, account_id, kind, amount, group_id, by_id, by_name) values ($1, $2, $3, $4, 'capital', 100, $1, $5, 'Test')", params: [id, t, no(), a, newId()] }; },
  quotations: withParents((t, p) => quotation(t, p)),
  quotation_lines: withParents((t, p) => { const q = newId(); return { before: [quotation(t, p, q)], sql: "insert into quotation_lines (tenant_id, quotation_id, pos, name, qty, unit_price, discount, line_discount, vat_rate, inclusive, total) values ($1, $2, 0, 'Test', 1, 100, '{}', 0, 0, true, 100)", params: [t, q] }; }),
  challans: withParents((t, p) => { const q = newId(); return { before: [quotation(t, p, q)], ...challan(t, p, q) }; }),
  challan_lines: withParents((t, p) => { const q = newId(), c = newId(); return { before: [quotation(t, p, q), challan(t, p, q, c)], sql: "insert into challan_lines (tenant_id, challan_id, pos, name, qty) values ($1, $2, 0, 'Test', 1)", params: [t, c] }; }),
  staff_targets: withMember((t, m) => ({ sql: "insert into staff_targets (tenant_id, member_id, month, target, by_name) values ($1, $2, '2026-12', 100, 'Test')", params: [t, m] })),

  // ── selling units, photos, size charts, dealer levels, held sales ──
  product_units: withParents((t, p) => ({ sql: "insert into product_units (tenant_id, product_id, unit_id, factor) values ($1, $2, $3, 24)", params: [t, p.product, p.unit] })),
  product_images: withParents((t, p) => {
    const f = newId();
    return { before: [{ sql: "insert into files (id, tenant_id, kind, key, mime, size, created_by) values ($1, $2, 'product_image', $3, 'image/png', 10, $4)", params: [f, t, `k/${newId()}`, newId()] }], sql: "insert into product_images (tenant_id, product_id, file_id, pos) values ($1, $2, $3, 0)", params: [t, p.product, f] };
  }),
  size_charts: (t) => ({ sql: "insert into size_charts (id, tenant_id, name, name_bn, unit, columns, rows) values ($1, $2, 'Shirts', 'Shirts', 'inch', '[]', '[]')", params: [newId(), t] }),
  dealer_rules: withParents((t, p) => {
    const g = newId();
    return { before: [{ sql: "insert into customer_groups (id, tenant_id, name, name_bn) values ($1, $2, $3, 'x')", params: [g, t, newId()] }], sql: "insert into dealer_rules (tenant_id, group_id, product_id, min_qty) values ($1, $2, $3, 12)", params: [t, g, p.product] };
  }),
  held_sales: withParents((t, p) => ({ sql: "insert into held_sales (id, tenant_id, branch_id, label, cart, items, total, held_by_id, held_by_name, held_at, expires_at) values ($1, $2, $3, 'Test', '{}', 1, 100, $4, 'Test', now(), now())", params: [newId(), t, p.branch, newId()] })),

  // ── service, kisti and used goods ──
  service_jobs: withParents((t, p) => serviceJob(t, p)),
  service_job_parts: withParents((t, p) => { const j = newId(); return { before: [serviceJob(t, p, j)], sql: "insert into service_job_parts (id, tenant_id, job_id, product_id, name, qty, price, cost, by_name) values ($1, $2, $3, $4, 'Test', 1, 100, 50, 'Test')", params: [newId(), t, j, p.product] }; }),
  service_job_events: withParents((t, p) => { const j = newId(); return { before: [serviceJob(t, p, j)], sql: "insert into service_job_events (id, tenant_id, job_id, kind, by_name) values ($1, $2, $3, 'note', 'Test')", params: [newId(), t, j] }; }),
  service_job_photos: withParents((t, p) => { const j = newId(); return { before: [serviceJob(t, p, j)], sql: "insert into service_job_photos (id, tenant_id, job_id, photo_key) values ($1, $2, $3, 'x')", params: [newId(), t, j] }; }),
  kisti_plans: withParents((t, p) => kistiPlan(t, p)),
  kisti_dues: withParents((t, p) => { const k = newId(), { before, ...plan } = kistiPlan(t, p, k); return { before: [...before, plan], sql: "insert into kisti_dues (tenant_id, plan_id, pos, due_on, amount) values ($1, $2, 0, current_date, 100)", params: [t, k] }; }),
  kisti_payments: withParents((t, p) => {
    const k = newId(), c = newId(), e = newId(), { before, ...plan } = kistiPlan(t, p, k, c);
    return {
      before: [...before, plan, { sql: "insert into khata_entries (id, tenant_id, customer_id, kind, amount, ref_type, by_name) values ($1, $2, $3, 'got', 100, 'collection', 'Test')", params: [e, t, c] }],
      sql: "insert into kisti_payments (id, tenant_id, plan_id, entry_id, kind, amount) values ($1, $2, $3, $4, 'paid', 100)", params: [newId(), t, k, e],
    };
  }),
  used_purchases: withParents((t, p) => {
    const g = newId();
    return {
      before: [grn(t, p, g)],
      sql: "insert into used_purchases (id, tenant_id, number, branch_id, product_id, grn_id, supplier_id, grade, price, method, seller_name, seller_phone, seller_nid, search_text, by_id, by_name) values ($1, $2, $3, $4, $5, $6, $7, 'A', 100, 'cash', 'Test', '01700000000', '1234567890', 'test', $8, 'Test')",
      params: [newId(), t, no(), p.branch, p.product, g, p.supplier, newId()],
    };
  }),

  // ── online growth ──
  store_growth_settings: (t) => ({ sql: "insert into store_growth_settings (tenant_id, doc) values ($1, '{}')", params: [t] }),
  store_checkout_drafts: (t) => ({ sql: "insert into store_checkout_drafts (id, tenant_id, visitor, name, phone, district, upazila, line, items, value) values ($1, $2, $3, '', '01700000000', '', '', '', '[]', 0)", params: [newId(), t, newId()] }),
  order_notices: withOrder((t, _p, o) => ({ sql: "insert into order_notices (tenant_id, order_id, moment) values ($1, $2, 'received')", params: [t, o] })),
  store_tracking_events: (t) => ({ sql: "insert into store_tracking_events (id, tenant_id, provider, event, event_id) values ($1, $2, 'facebook', 'Purchase', $3)", params: [newId(), t, newId()] }),
  shop_whatsapp_accounts: (t) => ({ sql: "insert into shop_whatsapp_accounts (tenant_id, phone_number_id, business_id, hook_token) values ($1, '1', '2', $2)", params: [t, newId()] }),
  courier_histories: (t) => ({ sql: "insert into courier_histories (tenant_id, courier, phone, delivered, returned) values ($1, $2, '01700000000', 1, 0)", params: [t, newId()] }),
  wallet_payments: withOrder((t, _p, o) => ({ sql: "insert into wallet_payments (id, tenant_id, order_id, method, number, trx_id, sender, amount) values ($1, $2, $3, 'bkash', '01700000000', $4, '1234', 100)", params: [newId(), t, o, newId()] })),
  sms_campaigns: (t) => campaign(t),
  sms_campaign_people: (t) => {
    const k = newId(), c = newId();
    return { before: [campaign(t, k), customer(t, c)], sql: "insert into sms_campaign_people (tenant_id, campaign_id, customer_id, parts) values ($1, $2, $3, 1)", params: [t, k, c] };
  },
  store_sales_pages: withParents((t, p) => ({ sql: "insert into store_sales_pages (id, tenant_id, slug, title, product_id, doc) values ($1, $2, $3, 'Test', $4, '{}')", params: [newId(), t, newId(), p.product] })),
  store_enquiries: (t) => ({ sql: "insert into store_enquiries (id, tenant_id, name, phone) values ($1, $2, 'Test', '01700000000')", params: [newId(), t] }),
  store_reviews: withOrder((t, p, o) => ({ sql: "insert into store_reviews (id, tenant_id, product_id, order_id, name, stars, text) values ($1, $2, $3, $4, 'Test', 5, 'Good')", params: [newId(), t, p.product, o] })),

  // ── open data ──
  data_imports: (t) => dataImport(t),
  data_import_rows: (t) => { const i = newId(); return { before: [dataImport(t, i)], sql: "insert into data_import_rows (tenant_id, import_id, line) values ($1, $2, 2)", params: [t, i] }; },
  api_keys: (t) => ({ sql: "insert into api_keys (id, tenant_id, name, key_hash, hint, scopes, created_by, created_by_name) values ($1, $2, 'Test', $3, 'dek_x', '{}', $4, 'Test')", params: [newId(), t, newId(), newId()] }),
  webhook_endpoints: (t) => endpoint(t),
  webhook_deliveries: (t) => { const e = newId(); return { before: [endpoint(t, e)], sql: "insert into webhook_deliveries (id, tenant_id, endpoint_id, event) values ($1, $2, $3, 'test')", params: [newId(), t, e] }; },
};

const moneyAccount = (t: string, id = newId()): Stmt => ({ sql: "insert into money_accounts (id, tenant_id, kind, name, start_day, by_id, by_name) values ($1, $2, 'cash', 'Test', current_date, $3, 'Test')", params: [id, t, newId()] });
const quotation = (t: string, p: Parents, id = newId()): Stmt => ({
  sql: "insert into quotations (id, tenant_id, number, branch_id, name, valid_until, cart_discount, subtotal, discount_total, sd_total, vat_total, rounding, total, by_id, by_name) values ($1, $2, $3, $4, 'Test', current_date, '{}', 100, 0, 0, 0, 0, 100, $5, 'Test')",
  params: [id, t, no(), p.branch, newId()],
});
const challan = (t: string, p: Parents, q: string, id = newId()): Stmt => ({ sql: "insert into challans (id, tenant_id, number, branch_id, quotation_id, name, address, by_id, by_name) values ($1, $2, $3, $4, $5, 'Test', 'Road 1', $6, 'Test')", params: [id, t, no(), p.branch, q, newId()] });
