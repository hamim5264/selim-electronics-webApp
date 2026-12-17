// Z-report (docs/phase-D §3.2): sales by tender, returns, discounts, VAT, cash movements, expected vs counted.
// Printable on the receipt printer (80mm) from the session screen or right after closing.
import { useShop } from "../../data/shop/store";
import { denomTotal } from "../../data/shop/money";
import { shopConnected } from "../../data/shop/connected";
import { figuresOf, useServerSales, useSession } from "../../data/shop/useSales";
import type { RegisterSession, ShopDb } from "../../data/shop/types";
import { TENDER_LABEL } from "../../data/shop/reports";
import { useLocale } from "../../i18n";
import { formatDate, formatMoney, formatTime } from "../../i18n/format";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { EmptyState, Skeleton } from "../../ui/States";
import { Card, KV, Page, printNode, useMerchantNav } from "../kit";
import { MOVE_REASON } from "./SessionDialogs";
import { useNames } from "../money/shared";
import type { Tender } from "../../data/shop/types";
import { brand } from "../../brand";

type Names = ReturnType<typeof useNames>;
const m = (p: number) => formatMoney(p, { decimals: 2 });

/** The paper Z-report: plain inline styles so it prints the same everywhere. */
export function ZReportView({ db, s, names }: { db: ShopDb; s: RegisterSession; names: Names }) {
  const sum = figuresOf(db, s); // null for somebody who closes without seeing what the drawer should hold
  const moves = db.cashMovements.filter(x => x.sessionId === s.id);
  const row = (k: string, v: string, bold = false, key?: string | number) => <div key={key} style={{ display: "flex", justifyContent: "space-between", fontWeight: bold ? 700 : 400, padding: "1px 0" }}><span>{k}</span><span>{v}</span></div>;
  const hr = <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />;
  return (
    <div style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: "11px", color: "#000", width: "72mm", padding: "2mm" }}>
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: "13px" }}>{db.settings.nameEn}</div>
      <div style={{ textAlign: "center" }}>Z-REPORT {s.number}</div>
      <div style={{ textAlign: "center" }}>{names.branch(s.branchId)} · {names.register(s.registerId)}</div>
      {hr}
      {row("Opened", `${formatDate(s.openedAt, { time: true })}`)}
      {row("by", names.staff(s.openedBy))}
      {s.closedAt && row("Closed", formatDate(s.closedAt, { time: true }))}
      {s.closedBy && row("by", names.staff(s.closedBy))}
      {hr}
      {!sum && <>{row("Opening float", m(s.float))}{s.status === "closed" && row("Counted", m(s.counted ?? 0), true)}</>}
      {sum && <>
      {row(`Sales (${sum.salesCount})`, m(sum.salesTotal), true)}
      {Object.entries(sum.byTender).map(([t, v]) => row(`  ${TENDER_LABEL[t as Tender]?.[0] ?? t}`, m(v), false, t))}
      {row(`Returns (${sum.returnsCount})`, m(-sum.returnsTotal))}
      {row(`Voids (${sum.voidsCount})`, m(-sum.voids))}
      {row("Discounts given", m(sum.discounts))}
      {row("VAT collected", m(sum.vat))}
      {sum.sd ? row("SD collected", m(sum.sd)) : null}
      {hr}
      <div style={{ fontWeight: 700 }}>CASH DRAWER</div>
      {row("Opening float", m(sum.float))}
      {row("+ Cash sales", m(sum.cashSales))}
      {sum.collections ? row("+ Dues collected", m(sum.collections)) : null}
      {sum.giftCardCash ? row("+ Gift cards sold", m(sum.giftCardCash)) : null}
      {sum.cashIn ? row("+ Cash in", m(sum.cashIn)) : null}
      {sum.cashRefunds ? row("- Cash refunds", m(-sum.cashRefunds)) : null}
      {sum.voidRefunds ? row("- Voided cash", m(-sum.voidRefunds)) : null}
      {sum.cashOut ? row("- Cash out", m(-sum.cashOut)) : null}
      {sum.expenses ? row("- Expenses paid", m(-sum.expenses)) : null}
      {sum.supplierPayments ? row("- Supplier payments", m(-sum.supplierPayments)) : null}
      {row("Expected", m(s.status === "closed" ? s.expected ?? sum.expected : sum.expected), true)}
      {s.status === "closed" && row("Counted", m(s.counted ?? 0), true)}
      {s.status === "closed" && row((s.variance ?? 0) < 0 ? "SHORT" : (s.variance ?? 0) > 0 ? "OVER" : "Variance", m(Math.abs(s.variance ?? 0)), true)}
      </>}
      {s.note && <div style={{ marginTop: "4px" }}>Note: {s.note}</div>}
      {moves.length > 0 && <>{hr}<div style={{ fontWeight: 700 }}>CASH MOVEMENTS</div>{moves.map(x => row(`${formatTime(x.at)} ${MOVE_REASON[x.reason][0]}`, m(x.kind === "cash_in" ? x.amount : -x.amount), false, x.id))}</>}
      {s.countedDenoms && <>{hr}<div style={{ fontWeight: 700 }}>COUNT</div>{Object.entries(s.countedDenoms).filter(([, n]) => n).sort((a, b) => Number(b[0]) - Number(a[0])).map(([v, n]) => row(`Tk ${v} x ${n}`, m(Number(v) * 100 * n), false, v))}{row("Total", m(denomTotal(s.countedDenoms)), true)}</>}
      {hr}
      <div style={{ marginTop: "16px", display: "flex", gap: "12px" }}><div style={{ flex: 1, borderTop: "1px solid #000", textAlign: "center", paddingTop: "2px" }}>Cashier</div><div style={{ flex: 1, borderTop: "1px solid #000", textAlign: "center", paddingTop: "2px" }}>Manager</div></div>
      <div style={{ textAlign: "center", marginTop: "8px", fontSize: "9px" }}>Printed {formatDate(new Date(), { time: true })} · {brand.name}</div>
    </div>
  );
}

export const printZ = (db: ShopDb, s: RegisterSession, names: Names) => printNode(<ZReportView db={db} s={s} names={names} />, "80mm auto");

export default function ZReport({ id }: { id: string }) {
  const { tr, bn, money, date, num } = useLocale();
  const names = useNames();
  const db = useShop(d => d);
  const { go } = useMerchantNav();
  const { session: s, loading } = useSession(id);
  const page = useServerSales(shopConnected ? { sessionId: id, limit: 200 } : null);
  if (loading) return <Page title={tr("Z-report", "জেড-রিপোর্ট")} back={{ label: tr("Cash", "নগদ"), to: "cash" }}><Skeleton className="h-64 w-full" /></Page>;
  if (!s) return <Page title="Z-report" back={{ label: tr("Cash", "নগদ"), to: "cash" }}><EmptyState title={tr("Session not found", "সেশন পাওয়া যায়নি")} /></Page>;
  const sum = figuresOf(db, s);
  const sales = shopConnected ? page.rows : db.sales.filter(x => x.sessionId === s.id);
  return (
    <Page title={`${tr("Z-report", "জেড-রিপোর্ট")} ${s.number}`} back={{ label: tr("Cash", "নগদ"), to: "cash" }}
      subtitle={<span className="flex flex-wrap items-center gap-2">{names.branch(s.branchId)} · {names.register(s.registerId)} · {date(s.openedAt, true)}{s.closedAt ? ` → ${date(s.closedAt, true)}` : ""}<StatusBadge tone={s.status === "open" ? "success" : "neutral"}>{s.status === "open" ? tr("Open", "খোলা") : tr("Closed", "বন্ধ")}</StatusBadge></span>}
      actions={<Button icon="printer" onClick={() => printZ(db, s, names)}>{tr("Print Z-report", "জেড-রিপোর্ট প্রিন্ট")}</Button>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {!sum && <Card><p className="text-[13.5px] text-neutral-600">{tr("You close without seeing what the drawer should hold. A manager reviews the difference.", "ড্রয়ারে কত থাকার কথা তা না দেখেই আপনি বন্ধ করেন। ম্যানেজার পার্থক্য দেখবেন।")}</p><KV k={tr("Float", "ফ্লোট")} v={money(s.float)} />{s.counted != null && <KV k={tr("Counted", "গণনা")} v={money(s.counted)} />}</Card>}
          {sum && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card><div className="text-[12px] text-neutral-500">{tr("Sales", "বিক্রি")}</div><div className="text-[20px] font-bold tabular-nums">{money(sum.salesTotal)}</div><div className="text-[12px] text-neutral-500">{num(sum.salesCount)} {tr("invoices", "ইনভয়েস")}</div></Card>
            <Card><div className="text-[12px] text-neutral-500">{tr("Expected cash", "প্রত্যাশিত নগদ")}</div><div className="text-[20px] font-bold tabular-nums">{money(s.status === "closed" ? s.expected ?? sum.expected : sum.expected)}</div></Card>
            <Card><div className="text-[12px] text-neutral-500">{tr("Counted", "গণনা")}</div><div className="text-[20px] font-bold tabular-nums">{s.counted != null ? money(s.counted) : "—"}</div></Card>
            <Card><div className="text-[12px] text-neutral-500">{tr("Variance", "পার্থক্য")}</div><div className={`text-[20px] font-bold tabular-nums ${(s.variance ?? 0) < 0 ? "text-red-600" : (s.variance ?? 0) > 0 ? "text-amber-700" : ""}`}>{s.variance != null ? money(s.variance) : "—"}</div>{s.note && <div className="truncate text-[12px] text-neutral-500">{s.note}</div>}</Card>
          </div>}
          {sum && <Card title={tr("Sales by tender", "মাধ্যম অনুযায়ী বিক্রি")}>
            <div className="space-y-1 text-[13.5px]">
              {Object.entries(sum.byTender).map(([t, v]) => <KV key={t} k={bn ? TENDER_LABEL[t as Tender]?.[1] ?? t : TENDER_LABEL[t as Tender]?.[0] ?? t} v={money(v)} />)}
              <KV k={tr("Returns", "ফেরত")} v={`${num(sum.returnsCount)} · ${money(sum.returnsTotal)}`} />
              <KV k={tr("Voids", "বাতিল")} v={`${num(sum.voidsCount)} · ${money(sum.voids)}`} />
              <KV k={tr("Discounts", "ছাড়")} v={money(sum.discounts)} />
              <KV k={tr("VAT collected", "ভ্যাট আদায়")} v={money(sum.vat)} />
            </div>
          </Card>}
          <Card title={tr("Invoices in this session", "এই সেশনের ইনভয়েস")} pad={false}>
            {sales.length ? <ul className="divide-y divide-neutral-100">{sales.map(x => <li key={x.id}><button onClick={() => go(`sales/${x.id}`)} className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-neutral-50"><span>{x.invoiceNo} · {date(x.createdAt, true).split(", ")[1]}</span><span className={`font-semibold tabular-nums ${x.status === "void" ? "text-neutral-400 line-through" : ""}`}>{money(x.total)}</span></button></li>)}</ul> : <p className="p-4 text-[13px] text-neutral-500">{page.error && shopConnected ? page.error : page.loading && shopConnected ? tr("Loading…", "লোড হচ্ছে…") : tr("No sales", "কোনো বিক্রি নেই")}</p>}
            {shopConnected && page.more && <button onClick={page.more} className="w-full border-t border-neutral-100 py-2.5 text-[13px] font-semibold">{tr("Show more", "আরও দেখান")}</button>}
          </Card>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4"><div className="mx-auto w-fit bg-white p-2 shadow-sm"><ZReportView db={db} s={s} names={names} /></div></div>
      </div>
    </Page>
  );
}
