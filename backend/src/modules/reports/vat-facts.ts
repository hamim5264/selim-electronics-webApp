import { bookFact, shareOut, type BookLine, type BookMove } from "@devengine/core/reports/book";
import type { BookFact, Facts } from "@devengine/core/reports/facts";
import { dhakaDay } from "@devengine/core/reports/kit";
import { noteForm, transferForm, type MushakDoc, type MushakSide } from "@devengine/core/reports/vat";
import { VAT_RULES, purchaseVat, turnoverMonths, turnoverOf, type Turnover, type VatStatus } from "@devengine/core/vat";
import { AppError } from "../../common/errors/app-error.js";
import { sql, type Sql } from "../../db/sql.js";
import type { Tx } from "../../db/tenant-db.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { BACK, PARENT, PNAME, SOLD, during, here, rows, type Gather, type Scope } from "./scope.js";

const settingsOf = async (tx: Tx) => readSettings(tx, (await rows<{ id: string }>(tx, sql`select current_setting('app.tenant_id') as id`))[0].id);
export const vatStatus = async (tx: Tx): Promise<VatStatus> => (await settingsOf(tx)).tax.value.vat.status;

type GrnLine = { grn: string; number: string; at: string; supplier: string; address: string; bin: string; no: string | null; date: string | null; vat: number | null; bank: boolean | null; productId: string; product: string; rate: number; kept: boolean; qty: number; gross: number; landed: number };
/** Goods received in the report, receipt by receipt. */
async function receipts(s: Scope): Promise<GrnLine[][]> {
  const found = await rows<GrnLine>(s.tx, sql`
    select g.id as grn, g.number, g.at, c.name as supplier, coalesce(c.address, '') as address, coalesce(c.bin, '') as bin, g.vat_invoice_no as no, to_char(g.vat_invoice_date, 'YYYY-MM-DD') as date, g.vat_amount as vat, g.vat_paid_by_bank as bank,
           p.id as "productId", ${PNAME} as product, p.vat_rate::float8 as rate, (p.track_stock and p.kind = 'standard') as kept, l.qty::float8 as qty, round(coalesce(l.pack_qty * l.pack_cost, l.qty * l.cost))::bigint as gross, round(l.qty * l.landed_cost)::bigint as landed
      from grns g join grn_lines l on l.tenant_id = g.tenant_id and l.grn_id = g.id join suppliers c on c.tenant_id = g.tenant_id and c.id = g.supplier_id join products p on p.tenant_id = l.tenant_id and p.id = l.product_id ${PARENT}
     where ${during(s, sql`g.at`)} and ${here(s, sql`g.branch_id`)} order by g.at, g.id, l.pos`);
  const by = new Map<string, GrnLine[]>();
  for (const l of found) by.set(l.grn, [...(by.get(l.grn) ?? []), l]);
  return [...by.values()];
}
const purchase = (ls: GrnLine[]) => purchaseVat(ls.map((l) => ({ gross: l.gross, rate: l.rate })), ls[0].vat === null ? null : { vat: ls[0].vat, paidByBank: !!ls[0].bank }, ls[0].bin || null);
const seller = (l: GrnLine) => ({ name: l.supplier, address: l.address, id: l.bin });
const total = (ls: GrnLine[]) => ls.reduce((n, l) => n + l.gross, 0);

export async function returnFacts(s: Scope): Promise<Facts["vat-9.1"]> {
  const sales = await rows<{ rate: number; value: number; sd: number; vat: number }>(s.tx, sql`with sold as (${SOLD(s)}) select vat_rate::float8 as rate, sum(base)::bigint as value, sum(sd)::bigint as sd, sum(vat)::bigint as vat from sold group by 1 order by 1 desc`);
  const [credit] = await rows<{ value: number; sd: number; vat: number }>(s.tx, sql`with back as (${BACK(s)}) select coalesce(sum(base), 0)::bigint as value, coalesce(sum(sd), 0)::bigint as sd, coalesce(sum(vat), 0)::bigint as vat from back`);
  const [debit] = await rows<{ value: number; vat: number }>(s.tx, sql`select coalesce(sum(n.amount - n.vat), 0)::bigint as value, coalesce(sum(n.vat), 0)::bigint as vat from debit_notes n join sales s on s.tenant_id = n.tenant_id and s.id = n.sale_id where ${during(s, sql`n.at`)} and ${here(s, sql`s.branch_id`)}`);
  return { status: await vatStatus(s.tx), sales, credit, debit, purchases: (await receipts(s)).map(purchase) };
}
export async function vatCounts(s: Scope) {
  return (await rows<{ sales: number; purchases: number; returns: number; debits: number }>(s.tx, sql`
    select (select count(*)::int from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}) as sales, (select count(*)::int from grns g where ${during(s, sql`g.at`)} and ${here(s, sql`g.branch_id`)}) as purchases,
           (select count(*)::int from returns r where ${during(s, sql`r.at`)} and ${here(s, sql`r.branch_id`)}) as returns, (select count(*)::int from debit_notes n join sales s on s.tenant_id = n.tenant_id and s.id = n.sale_id where ${during(s, sql`n.at`)} and ${here(s, sql`s.branch_id`)}) as debits`))[0];
}

/** Buyer of a sale `s`: needs the join below. */
const BUYER: Sql = sql`coalesce(c.name_en, 'Walk-in') as "buyerName", coalesce(a.address, '') as "buyerAddress", coalesce(c.tax_id, '') as "buyerId"`;
const BUYER_JOIN: Sql = sql`left join customers c on c.tenant_id = s.tenant_id and c.id = s.customer_id
  left join lateral (select concat_ws(', ', x.line, nullif(x.area, ''), nullif(x.district, '')) as address from customer_addresses x where x.tenant_id = c.tenant_id and x.customer_id = c.id order by x.id limit 1) a on true`;
type Buyer = { buyerName: string; buyerAddress: string; buyerId: string };
const buyer = (b: Buyer) => ({ name: b.buyerName, address: b.buyerAddress, id: b.buyerId });

/** Goods in, goods sold and every other movement, for the registers. A sale's goods count on the day of the sale, also when it reached the server later. */
async function book(s: Scope): Promise<BookFact> {
  const when = sql`coalesce(sa.sold_at, m.at)`, sale = sql`left join sales sa on m.ref_type = 'sale' and sa.tenant_id = m.tenant_id and sa.id = m.ref_id`;
  // Nothing is sold after it was recorded, so movements before the first day all belong to the opening balance.
  const opening = await rows<{ id: string; qty: number; value: number }>(s.tx, sql`
    select id, sum(qty)::float8 as qty, sum(value)::bigint as value from (
      select m.product_id as id, sum(m.qty) as qty, sum(round(m.qty * m.unit_cost)) as value from stock_movements m where m.at < ${s.from} and ${here(s, sql`m.branch_id`)} group by 1
      union all select m.product_id, m.qty, round(m.qty * m.unit_cost) from sales sa join stock_movements m on m.tenant_id = sa.tenant_id and m.ref_id = sa.id and m.ref_type = 'sale' where sa.sold_at < ${s.from} and m.at >= ${s.from} and ${here(s, sql`m.branch_id`)}
    ) x group by 1`);
  const moves = await rows<BookMove>(s.tx, sql`
    with x as (select m.ref_id, m.product_id, m.reason, min(${when}) as at, sum(m.qty)::float8 as qty, sum(round(m.qty * m.unit_cost))::bigint as value, min(m.ref_type) as kind
                 from stock_movements m ${sale} where m.at >= ${s.from} and (m.at < ${s.to} or m.ref_type = 'sale') and ${during(s, when)} and ${here(s, sql`m.branch_id`)} group by 1, 2, 3)
    select x.ref_id as ref, p.id as "productId", ${PNAME} as product, x.at, x.reason, x.qty, x.value, coalesce(sa.invoice_no, g.number, r.number, t.number, o.order_no, '') as doc
      from x join products p on p.id = x.product_id ${PARENT} left join sales sa on sa.id = x.ref_id left join grns g on g.id = x.ref_id left join returns r on r.id = x.ref_id left join transfers t on t.id = x.ref_id left join orders o on o.id = x.ref_id order by x.at, x.ref_id`);
  const bought = (await receipts(s)).flatMap((ls): BookLine[] => {
    const vat = shareOut(ls[0].vat ?? 0, ls.map((l) => l.gross));
    return ls.map((l, i) => ({ kind: "purchase", ref: l.grn, productId: l.productId, product: l.product, at: l.at, qty: l.qty, value: l.gross - vat[i], sd: 0, vat: vat[i], cost: l.landed, kept: l.kept, party: seller(l), doc: l.no ?? l.number, docAt: l.date ?? dhakaDay(l.at), remark: l.no ? l.number : "" }));
  });
  const sold = (await rows<Buyer & { ref: string; productId: string; product: string; at: string; qty: number; value: number; sd: number; vat: number; cost: number; kept: boolean; doc: string }>(s.tx, sql`
    with sold as (${SOLD(s)})
    select l.sale_id as ref, p.id as "productId", ${PNAME} as product, l.sold_at as at, l.qty::float8 as qty, l.base as value, l.sd, l.vat, l.cost, (p.track_stock and p.kind = 'standard') as kept, l.invoice_no as doc, ${BUYER}
      from sold l join sales s on s.id = l.sale_id join products p on p.tenant_id = s.tenant_id and p.id = l.product_id ${PARENT} ${BUYER_JOIN} order by l.sold_at, l.sale_id, l.pos`))
    .map(({ buyerName, buyerAddress, buyerId, ...l }): BookLine => ({ ...l, kind: "sale", party: buyer({ buyerName, buyerAddress, buyerId }), docAt: dhakaDay(l.at), remark: "" }));
  return bookFact(Object.fromEntries(opening.map(({ id, ...o }) => [id, o])), [...bought, ...sold], moves);
}

/** Rows of tenant_settings the general settings screen doesn't show. */
const BEFORE = "turnover";
export const turnoverBefore = async (tx: Tx): Promise<Record<string, number>> => ((await tx.tenantSetting.findFirst({ where: { section: BEFORE } }))?.value as { before?: Record<string, number> } | undefined)?.before ?? {};
export async function saveTurnoverBefore(tx: Tx, tenantId: string, userId: string, before: Record<string, number>): Promise<void> {
  await tx.tenantSetting.upsert({ where: { tenantId_section: { tenantId, section: BEFORE } }, create: { tenantId, section: BEFORE, value: { before }, updatedBy: userId }, update: { value: { before }, version: { increment: 1 }, updatedBy: userId } });
}
/** Always the whole shop: the limits are for the business, not for a branch. */
export async function turnoverNow(tx: Tx, now: Date): Promise<Turnover> {
  const since = new Date(`${turnoverMonths(now)[0]}-01T00:00:00+06:00`), month = (c: Sql) => sql`to_char(${c} at time zone 'Asia/Dhaka', 'YYYY-MM')`;
  const found = await rows<{ month: string; n: number }>(tx, sql`
    select month, sum(n)::bigint as n from (select ${month(sql`s.sold_at`)} as month, sum(s.total) as n from sales s where s.status <> 'void' and s.sold_at >= ${since} group by 1 union all select ${month(sql`r.at`)}, -sum(r.total) from returns r where r.at >= ${since} group by 1) x group by 1`);
  return turnoverOf(now, Object.fromEntries(found.map((r) => [r.month, r.n])), await turnoverBefore(tx));
}

export const VAT_FACTS: Pick<Gather, "vat-9.1" | "mushak-6.1" | "mushak-6.2" | "mushak-6.2.1" | "mushak-6.10" | "mushak-6.7" | "mushak-6.8" | "mushak-6.5" | "turnover"> = {
  "vat-9.1": returnFacts,
  "mushak-6.1": book, "mushak-6.2": book, "mushak-6.2.1": book,
  "mushak-6.10": async (s) => ({
    rows: [
      ...(await receipts(s)).filter((ls) => total(ls) > VAT_RULES.bigInvoice).map((ls) => ({ side: "purchase" as const, doc: ls[0].no ?? ls[0].number, at: ls[0].date ?? ls[0].at, value: total(ls), party: seller(ls[0]) })),
      ...(await rows<Buyer & { doc: string; at: string; value: number }>(s.tx, sql`select s.invoice_no as doc, s.sold_at as at, s.total as value, ${BUYER} from sales s ${BUYER_JOIN} where s.status <> 'void' and s.total > ${VAT_RULES.bigInvoice} and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)} order by s.sold_at, s.id`))
        .map((r) => ({ side: "sale" as const, doc: r.doc, at: r.at, value: r.value, party: buyer(r) })),
    ],
  }),
  "mushak-6.7": async (s) => ({
    rows: await rows(s.tx, sql`
      with back as (${BACK(s)}), t as (select return_id, sum(base)::bigint as value, sum(sd)::bigint as sd, sum(vat)::bigint as vat from back group by 1)
      select r.id, r.number, r.at, s.invoice_no as "invoiceNo", coalesce(c.name_en, 'Walk-in') as buyer, coalesce(t.value, 0) as value, coalesce(t.sd, 0) as sd, coalesce(t.vat, 0) as vat, r.total, r.reason
        from returns r join sales s on s.tenant_id = r.tenant_id and s.id = r.sale_id left join customers c on c.tenant_id = s.tenant_id and c.id = s.customer_id left join t on t.return_id = r.id where ${during(s, sql`r.at`)} and ${here(s, sql`r.branch_id`)} order by r.at desc, r.id desc`),
  }),
  "mushak-6.8": async (s) => ({
    rows: await rows(s.tx, sql`select n.id, n.number, n.at, s.invoice_no as "invoiceNo", coalesce(c.name_en, 'Walk-in') as buyer, n.amount, n.vat, n.reason
      from debit_notes n join sales s on s.tenant_id = n.tenant_id and s.id = n.sale_id left join customers c on c.tenant_id = s.tenant_id and c.id = s.customer_id where ${during(s, sql`n.at`)} and ${here(s, sql`s.branch_id`)} order by n.at desc, n.id desc`),
  }),
  "mushak-6.5": async (s) => ({
    rows: await rows(s.tx, sql`
      select t.id, t.number, t.sent_at as at, f.name_en as "from", d.name_en as "to", t.status,
             (select string_agg(${PNAME} || ' ×' || l.qty::float8, ', ' order by l.pos) from transfer_lines l join products p on p.tenant_id = l.tenant_id and p.id = l.product_id ${PARENT} where l.tenant_id = t.tenant_id and l.transfer_id = t.id) as items,
             coalesce((select -sum(round(m.qty * m.unit_cost)) from stock_movements m where m.tenant_id = t.tenant_id and m.ref_id = t.id and m.reason = 'transfer_out'), 0)::bigint as value
        from transfers t join branches f on f.tenant_id = t.tenant_id and f.id = t.from_branch_id join branches d on d.tenant_id = t.tenant_id and d.id = t.to_branch_id
       where ${during(s, sql`t.sent_at`)} and (${here(s, sql`t.from_branch_id`)} or ${here(s, sql`t.to_branch_id`)}) order by t.sent_at desc, t.id desc`),
  }),
  turnover: async (s) => ({ status: await vatStatus(s.tx), turnover: await turnoverNow(s.tx, s.now) }),
};

// ── one document on its form ─────────────────────────────────────────────────────────
type Sums = { qty: number | null; value: number; vat: number; sd: number };
export async function mushakDoc(tx: Tx, branches: string[] | null, kind: "transfer" | "credit" | "debit", id: string): Promise<MushakDoc> {
  const s = { branches } as Scope, gone = () => new AppError("not_found", "Document not found.");
  const { business: { value: b }, tax: { value: t } } = await settingsOf(tx);
  const own: MushakSide = { name: b.business.legalName || b.nameEn, bin: t.vat.bin ?? "", address: [b.address.area, b.address.upazila, b.address.district].filter(Boolean).join(", ") };
  if (kind === "transfer") {
    const [h] = await rows<{ number: string; at: string; fn: string; fa: string; dn: string; da: string }>(tx, sql`
      select t.number, coalesce(t.sent_at, t.created_at) as at, f.name_en as fn, concat_ws(', ', nullif(f.address, ''), nullif(f.district, '')) as fa, d.name_en as dn, concat_ws(', ', nullif(d.address, ''), nullif(d.district, '')) as da
        from transfers t join branches f on f.tenant_id = t.tenant_id and f.id = t.from_branch_id join branches d on d.tenant_id = t.tenant_id and d.id = t.to_branch_id where t.id = ${id}::uuid and (${here(s, sql`t.from_branch_id`)} or ${here(s, sql`t.to_branch_id`)})`);
    if (!h) throw gone();
    const lines = await rows<{ name: string; qty: number; value: number; rate: number }>(tx, sql`
      select ${PNAME} as name, l.qty::float8 as qty, p.vat_rate::float8 as rate, coalesce((select -sum(round(m.qty * m.unit_cost)) from stock_movements m where m.tenant_id = l.tenant_id and m.ref_id = l.transfer_id and m.product_id = l.product_id and m.reason = 'transfer_out'), 0)::bigint as value
        from transfer_lines l join products p on p.tenant_id = l.tenant_id and p.id = l.product_id ${PARENT} where l.transfer_id = ${id}::uuid order by l.pos`);
    return transferForm({ number: h.number, at: h.at, owner: own, from: { name: h.fn, address: h.fa }, to: { name: h.dn, address: h.da }, lines: lines.map(({ rate, ...l }) => ({ ...l, tax: Math.round((l.value * rate) / 100), remark: "" })) });
  }
  const doc = kind === "debit" ? sql`select n.number, n.at, n.reason, n.sale_id, n.amount - n.vat as value, n.vat, s.branch_id from debit_notes n join sales s on s.tenant_id = n.tenant_id and s.id = n.sale_id where n.id = ${id}::uuid` : sql`select r.number, r.at, r.reason, r.sale_id, 0::bigint as value, 0::bigint as vat, r.branch_id from returns r where r.id = ${id}::uuid`;
  const [h] = await rows<Buyer & { number: string; at: string; reason: string; value: number; vat: number; saleId: string; invoiceNo: string; soldAt: string }>(tx, sql`
    with d as (${doc}) select d.number, d.at, d.reason, d.value, d.vat, s.id as "saleId", s.invoice_no as "invoiceNo", s.sold_at as "soldAt", ${BUYER} from d join sales s on s.id = d.sale_id ${BUYER_JOIN} where ${here(s, sql`d.branch_id`)}`);
  if (!h) throw gone();
  const [supply] = await rows<Sums>(tx, sql`
    select sum(l.qty)::float8 as qty, sum(l.total - l.vat_amount - l.sd_amount)::bigint as value, sum(l.vat_amount)::bigint as vat, sum(l.sd_amount)::bigint as sd from sale_lines l
     where l.sale_id = ${h.saleId}::uuid and (${kind === "debit"} or exists (select 1 from return_lines x where x.tenant_id = l.tenant_id and x.return_id = ${id}::uuid and x.sale_line = l.pos))`);
  const change: Sums = kind === "debit" ? { qty: null, value: h.value, vat: h.vat, sd: 0 } : (await rows<Sums>(tx, sql`with back as (${BACK({ from: new Date(h.at), to: new Date(Date.parse(h.at) + 1), branches: null } as Scope)}) select sum(qty)::float8 as qty, sum(base)::bigint as value, sum(vat)::bigint as vat, sum(sd)::bigint as sd from back where return_id = ${id}::uuid`))[0];
  return noteForm({ kind, number: h.number, at: h.at, seller: own, buyer: { name: h.buyerName, bin: h.buyerId, address: h.buyerAddress }, invoice: { no: h.invoiceNo, at: h.soldAt }, reason: h.reason, supply, change });
}
