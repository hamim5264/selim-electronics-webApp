import type { Tx } from "./tenant-db.js";

const PREFIX = { po: "PO", grn: "GRN", transfer: "TR", count: "SC", adjustment: "ADJ", supplier_payment: "SP", supplier_return: "SR", expense: "EXP", payout: "PAY", payroll: "SAL", dispute: "DSP", account_entry: "AE", loan: "LN", job: "JOB", kisti: "KS", used: "UG" } as const;
export type DocKind = keyof typeof PREFIX;

/** The calendar year in Dhaka: documents made after midnight there belong to the new year. */
export const dhakaYear = (now: Date): number => Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Dhaka", year: "numeric" }).format(now));

/**
 * The next number of a document that counts per branch: invoice BR1-2026-000042, credit note CN1-2026-000003,
 * register session Z1-2026-00012, debit note DN1-2026-00001. The branch's place in the order they were opened never changes (branches are
 * archived, not deleted). The counter row stays locked until commit: no gaps, no doubles. Take it last, because
 * every other sale at the branch waits for it.
 */
const BRANCH_DOC = { sale: ["BR", 6], return: ["CN", 6], session: ["Z", 5], order: ["ORD", 5], debit: ["DN", 5], quotation: ["QT", 5], challan: ["CH", 5] } as const;
export async function nextBranchNumber(tx: Tx, tenantId: string, doc: keyof typeof BRANCH_DOC, branchId: string, now = new Date()): Promise<string> {
  const year = dhakaYear(now);
  const rows = await tx.$queryRaw<{ no: number; rank: number }[]>`
    insert into doc_sequences (tenant_id, scope, doc, year, next) values (${tenantId}::uuid, ${branchId}, ${doc}, ${year}, 2)
    on conflict (tenant_id, scope, doc, year) do update set next = doc_sequences.next + 1
    returning next - 1 as no,
      (select count(*)::int from branches b, branches me where me.id = ${branchId}::uuid and (b.created_at, b.id) <= (me.created_at, me.id)) as rank`;
  const [prefix, digits] = BRANCH_DOC[doc];
  return `${prefix}${rows[0].rank}-${year}-${String(rows[0].no).padStart(digits, "0")}`;
}

/**
 * The next number of a document, e.g. PO-2026-0007. The counter row stays locked until the
 * transaction ends, so numbers have no gaps and two requests never get the same one.
 */
export async function nextDocNumber(tx: Tx, tenantId: string, doc: DocKind, now = new Date()): Promise<string> {
  const year = dhakaYear(now);
  const rows = await tx.$queryRaw<{ no: number }[]>`
    insert into doc_sequences (tenant_id, scope, doc, year, next) values (${tenantId}::uuid, 'shop', ${doc}, ${year}, 2)
    on conflict (tenant_id, scope, doc, year) do update set next = doc_sequences.next + 1
    returning next - 1 as no`;
  return `${PREFIX[doc]}-${year}-${String(rows[0].no).padStart(4, "0")}`;
}
