// Reports, the VAT centre, finance and exports in both modes: built from the shop kept in this browser (demo), or asked
// from the server (connected mode). The figures come from the same presenters in packages/core either way.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DebitNoteView, ExportView, FinanceView, ReportView, TurnoverView, VatMonthView } from "@devengine/contracts/reports";
import type { GrnView } from "@devengine/contracts/purchases";
import type { ReportKey } from "@devengine/core/reports/facts";
import { vatSummary, type MushakDoc } from "@devengine/core/reports/vat";
import { alertOf, type TurnoverAlert } from "@devengine/core/vat";
import { apiBlob } from "../../api/client";
import { saveFile } from "../../workspace/export";
import { mockNow } from "../mock/store";
import type { Tenant } from "../types";
import { actorName, errorText, runShop } from "./actions";
import { fail } from "./base";
import { patchShop, shopApi, shopConnected, shopTurn, useShopStatus } from "./connected";
import { khataTotals } from "./ledger";
import { giftCardLiability } from "./money";
import { postOnce } from "./once";
import { cashDays, dayFacts, dayStart, DAY, expenseFacts, returnsIn, salesIn, sumBy, type Need, type ReportDef, type ReportParams } from "./reports";
import { shopStore, useShop, useShopTenant } from "./store";
import type { ShopDb, VatInvoice } from "./types";
import { debitNoteTx, mushakDoc, rollingTurnover, turnoverBeforeTx, VAT_FACTS, vatInvoiceTx } from "./vat";

export type Days = { from: string; to: string };
export type Answer<T> = { data: T | null; loading: boolean; error: string; reload: () => void };
type Names = ReportParams["names"];
export type Asked = Days & { branchId: string; names: Names; sees: (n: Need) => boolean };

/** Open answers load again after something was changed that they count. */
const open = new Set<() => void>();
export const reloadReports = () => open.forEach(run => run());

/** Connected: GET this path, again when it or the shop changes. Demo: worked out from the shop in this browser. `path` null: nothing. */
export function useAnswer<T>(path: string | null, demo: (db: ShopDb) => T | null): Answer<T> {
  const t = useShopTenant(), db = useShop(d => d), { loadedAt } = useShopStatus(t);
  const key = path && `${t.id}:${shopTurn(t)}:${path}`;
  const [state, setState] = useState<{ key: string | null; data: T | null; loading: boolean; error: string }>({ key: null, data: null, loading: true, error: "" });
  const turn = useRef(0);
  const run = useCallback(async () => {
    if (!shopConnected || !key || !path) return;
    const mine = ++turn.current;
    setState(s => ({ key, data: s.key === key ? s.data : null, loading: true, error: "" }));
    try {
      const data = await shopApi<T>(t, "GET", path, undefined, undefined, 60_000);
      if (mine === turn.current) setState({ key, data, loading: false, error: "" });
    } catch (e) {
      if (mine === turn.current) setState(s => ({ key, data: s.data, loading: false, error: errorText(e) }));
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!shopConnected || !key) return;
    const again = () => void run();
    open.add(again);
    again();
    return () => { open.delete(again); turn.current++; };
  }, [run, key, loadedAt]);
  const local = useMemo((): Pick<Answer<T>, "data" | "error"> => {
    if (shopConnected || !path) return { data: null, error: "" };
    try { return { data: demo(db), error: "" }; } catch (e) { return { data: null, error: errorText(e) }; }
    // `demo` is made anew on every render; `path` says what it builds
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, path]);
  if (!shopConnected || !path) return { ...local, loading: false, reload: () => undefined };
  return state.key === key ? { data: state.data, loading: state.loading, error: state.error, reload: () => void run() } : { data: null, loading: true, error: "", reload: () => void run() };
}

const params = (a: Asked): ReportParams => ({ from: dayStart(a.from), to: new Date(dayStart(a.to).getTime() + DAY), branchId: a.branchId, now: mockNow(), names: a.names, sees: a.sees });
const query = (a: Asked) => `from=${a.from}&to=${a.to}${a.branchId === "all" ? "" : `&branch=${a.branchId}`}`;
/** The server already leaves out what this person may not see; in the demo a change of role must build again. */
const role = (a: Asked) => (shopConnected ? "" : `&sees=${[a.sees("profit"), a.sees("cost"), a.sees("expected")].map(Number).join("")}`);

export const useReport = (def: ReportDef | undefined, a: Asked): Answer<ReportView> =>
  useAnswer(def ? `/reports/${def.key}?${query(a)}${role(a)}` : null, db => def!.build(db, params(a)));

export const useFinance = (a: Asked): Answer<FinanceView> =>
  useAnswer(`/finance?${query(a)}`, db => {
    const p = params(a), days = dayFacts(db, p), { get, give, owing } = khataTotals(db);
    return {
      revenue: sumBy(days, d => d.base - d.returnBase), cost: sumBy(days, d => d.cost - d.returnCost), expenses: expenseFacts(db, p).map(({ en, bn, amount }) => ({ en, bn, amount })).sort((x, y) => y.amount - x.amount), flow: cashDays(db, p),
      receivable: { get, give, owing }, payable: sumBy(db.suppliers.filter(s => s.payable > 0), s => s.payable), cards: giftCardLiability(db, p.now),
    };
  });

/** One month of the VAT return; `on` false while the plan doesn't have it. */
export const useVatMonth = (month: string, a: Pick<Asked, "branchId" | "names">, on: boolean): Answer<VatMonthView> =>
  useAnswer(on ? `/vat/month?month=${month}${a.branchId === "all" ? "" : `&branch=${a.branchId}`}` : null, db => {
    const [y, m] = month.split("-").map(Number), to = dayStart(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10));
    const p: ReportParams = { from: dayStart(`${month}-01`), to, branchId: a.branchId, now: mockNow(), names: a.names }, f = VAT_FACTS["vat-9.1"](db, p);
    return { ...vatSummary(f, to), counts: { sales: salesIn(db, p).length, purchases: f.purchases.length, returns: returnsIn(db, p).length, debits: VAT_FACTS["mushak-6.8"](db, p).rows.length } };
  });

export const useTurnover = (on = true): Answer<TurnoverView> =>
  useAnswer(on ? "/vat/turnover" : null, db => ({ status: db.settings.vat.status, turnover: rollingTurnover(db, mockNow()), before: db.turnoverBefore }));
/** What Home warns about: 12 months of sales near or above a limit of the VAT law. */
export function useTurnoverAlert(on = true): TurnoverAlert | null {
  const { data } = useTurnover(on);
  return data && alertOf(data.turnover, data.status);
}

// ── writes ───────────────────────────────────────────────────────────────────────
export async function saveTurnoverBefore(t: Tenant, before: Record<string, number>): Promise<void> {
  if (shopConnected) await shopApi(t, "PUT", "/vat/turnover", { before });
  else runShop(t, actorName(t), (d, ctx) => turnoverBeforeTx(d, before, ctx));
  reloadReports();
}
export async function issueDebitNote(t: Tenant, n: { saleId: string; amount: number; reason: string }): Promise<Pick<DebitNoteView, "id" | "number" | "vat">> {
  const note = shopConnected ? await postOnce<DebitNoteView>(t, "/vat/debit-notes", n) : runShop(t, actorName(t), (d, ctx) => debitNoteTx(d, n, ctx)).note;
  reloadReports();
  return note;
}
/** The supplier's Mushak-6.3 for goods already received; null takes it off. */
export async function saveVatInvoice(t: Tenant, grnId: string, vatInvoice: VatInvoice | null): Promise<void> {
  if (!shopConnected) return void runShop(t, actorName(t), (d, ctx) => vatInvoiceTx(d, grnId, vatInvoice, ctx));
  const v = await shopApi<GrnView>(t, "PUT", `/grns/${grnId}/vat-invoice`, { vatInvoice });
  patchShop(t, d => ({ grns: d.grns.map(g => (g.id === v.id ? v : g)) }));
}

/** One credit note, debit note or transfer on its Mushak form. */
export async function fetchMushakDoc(t: Tenant, kind: "transfer" | "credit" | "debit", id: string): Promise<MushakDoc> {
  if (shopConnected) return shopApi<MushakDoc>(t, "GET", `/vat/forms/${kind}/${id}`);
  const at = (b: string) => { const x = [...t.branches, ...(t.closedBranches ?? [])].find(y => y.id === b); return { name: x?.nameEn ?? b, address: [x?.address, x?.district].filter(Boolean).join(", ") }; };
  return mushakDoc(shopStore.get(t), kind, id, at) ?? fail("not_found", "Document not found");
}
/** Which form the rows of a list can be printed on. */
export const formOf = (key: ReportKey): "transfer" | "credit" | "debit" | null => (key === "mushak-6.5" ? "transfer" : key === "mushak-6.7" ? "credit" : key === "mushak-6.8" ? "debit" : null);

/** Connected mode: the server makes the file in the background; it is saved when ready. */
export async function exportFromServer(t: Tenant, report: string, d: Days & { branchId: string }, format: "csv" | "pdf" | "xlsx", lang: "en" | "bn"): Promise<void> {
  let v = await shopApi<ExportView>(t, "POST", "/exports", { report, from: d.from, to: d.to, branchId: d.branchId === "all" ? null : d.branchId, format, lang });
  for (let n = 0; v.status === "queued" || v.status === "running"; n++) {
    if (n > 400) throw new Error("The file is taking too long. Try a shorter time.");
    await new Promise(r => setTimeout(r, n < 10 ? 300 : 1500));
    v = await shopApi<ExportView>(t, "GET", `/exports/${v.id}`);
  }
  if (v.status === "failed") throw new Error(v.error ?? "The file couldn't be made. Try again.");
  saveFile(v.fileName, await apiBlob(`/t/${encodeURIComponent(t.slug)}/exports/${v.id}/file`, "shop"));
}
