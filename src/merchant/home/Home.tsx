// Merchant Home: setup checklist, today's numbers, 14-day sales, low stock, expiring batches, recent sales.
// Everything is computed from the shop db (the old hard-coded dashboard is gone).
import { useMemo } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { mockNow } from "../../data/mock/store";
import { DAY, expiring, lowStock } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import { khataTotals, overdueCustomers } from "../../data/shop/ledger";
import { turnoverAlert } from "../../data/shop/vat";
import Avatar, { ProductThumb } from "../../ui/Avatar";
import Button from "../../ui/Button";
import { StatCard } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { Page, productName, useMerchantNav } from "../kit";
import { tenderLabel } from "../sales/Receipt";
import SetupChecklist from "./SetupChecklist";

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);

export default function Home() {
  const { tr, bn, money, moneyShort, num, date } = useLocale();
  const { tenant } = useEntitlement();
  const { go, branchId } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const branchIds = branchId === "all" ? db.branchIds : [branchId];

  const s = useMemo(() => {
    const sales = db.sales.filter(x => x.status !== "void" && branchIds.includes(x.branchId));
    const today = dayKey(now), yest = dayKey(new Date(now.getTime() - DAY));
    const of = (k: string) => sales.filter(x => dayKey(new Date(x.createdAt)) === k);
    const t = of(today), y = of(yest);
    const sum = (l: typeof sales) => l.reduce((a, x) => a + x.total, 0);
    const profit = (l: typeof sales) => l.reduce((a, x) => a + x.lines.reduce((b, ln) => b + ln.total - ln.vatAmount - ln.sdAmount - ln.costSnapshot * ln.qty, 0), 0);
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(now.getTime() - (13 - i) * DAY);
      return { d, total: sum(of(dayKey(d))) };
    });
    const since = now.getTime() - 30 * DAY;
    const top = new Map<string, { qty: number; revenue: number }>();
    sales.filter(x => new Date(x.createdAt).getTime() >= since).forEach(x => x.lines.forEach(l => {
      const e = top.get(l.productId) ?? { qty: 0, revenue: 0 };
      top.set(l.productId, { qty: e.qty + l.qty, revenue: e.revenue + l.total });
    }));
    return {
      today: sum(t), count: t.length, yesterday: sum(y), profit: profit(t), days, recent: sales.slice(0, 6),
      top: [...top.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5),
    };
  }, [db, branchIds.join(), now.toDateString()]); // eslint-disable-line react-hooks/exhaustive-deps
  const dues = khataTotals(db);
  const overdue = useMemo(() => overdueCustomers(db, now).length, [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const vatAlert = useMemo(() => turnoverAlert(db, now), [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const low = useMemo(() => lowStock(db, branchIds).sort((a, b) => a.qty - b.qty), [db, branchIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const exp = useMemo(() => expiring(db, now, 60).filter(x => branchIds.includes(x.batch.branchId)), [db, branchIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...s.days.map(x => x.total));
  const delta = s.yesterday ? Math.round(((s.today - s.yesterday) / s.yesterday) * 100) : null;
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(now));
  const greet = h < 12 ? tr("Good morning", "শুভ সকাল") : h < 17 ? tr("Good afternoon", "শুভ অপরাহ্ন") : tr("Good evening", "শুভ সন্ধ্যা");

  return (
    <Page title={`${greet}, ${bn ? db.settings.nameBn || tenant.nameBn : db.settings.nameEn || tenant.name}`} subtitle={date(now)}
      actions={<>
        <Button variant="secondary" icon="plus" onClick={() => go("products/new")}>{tr("Add product", "পণ্য যোগ")}</Button>
        <Button icon="zap" onClick={() => go("pos")}>{tr("New sale", "নতুন বিক্রি")}</Button>
      </>}>
      <SetupChecklist />
      {vatAlert && (
        <button type="button" onClick={() => go("reports/vat")} className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left ${vatAlert.level === "over" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          <Icon name="alertCircle" size={18} className={vatAlert.level === "over" ? "mt-0.5 text-red-600" : "mt-0.5 text-amber-700"} />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">{vatAlert.level === "over"
              ? tr("Your turnover passed {t}: VAT registration may be required", "টার্নওভার {t} পেরিয়েছে: ভ্যাট নিবন্ধন লাগতে পারে", { t: moneyShort(vatAlert.threshold) })
              : tr("Your 12-month turnover is close to {t}", "১২ মাসের টার্নওভার {t}-এর কাছাকাছি", { t: moneyShort(vatAlert.threshold) })}</span>
            <span className="mt-0.5 block text-[12.5px] text-neutral-600">{tr("{total} in the last 12 months. Talk to your accountant; open the turnover monitor for details.", "গত ১২ মাসে {total}। হিসাবরক্ষকের সাথে কথা বলুন; বিস্তারিত দেখুন।", { total: moneyShort(vatAlert.total) })}</span>
          </span>
          <Icon name="chevronRight" size={16} className="mt-0.5 text-neutral-400" />
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Today's sales", "আজকের বিক্রি")} value={money(s.today)} icon="sales" trend={delta === null ? undefined : delta >= 0 ? "up" : "down"} sub={delta === null ? tr("No sales yesterday", "গতকাল বিক্রি নেই") : tr("{n}% vs yesterday", "গতকালের তুলনায় {n}%", { n: num(Math.abs(delta)) })} />
        <StatCard label={tr("Transactions", "লেনদেন")} value={num(s.count)} icon="receipt" sub={s.count ? tr("Avg {a}", "গড় {a}", { a: money(Math.round(s.today / s.count)) }) : tr("Today", "আজ")} />
        <StatCard label={tr("Gross profit", "মোট লাভ")} value={money(s.profit)} icon="trendUp" sub={tr("Today, before expenses", "আজ, খরচের আগে")} />
        <button type="button" onClick={() => go("khata")} className="text-left">
          <StatCard label={tr("Customer dues", "গ্রাহকের বাকি")} value={money(dues.get)} icon="wallet"
            sub={overdue ? tr("{n} customers · {o} overdue", "{n} জন · {o} জন মেয়াদোত্তীর্ণ", { n: num(dues.owing), o: num(overdue) }) : tr("{n} customers", "{n} জন গ্রাহক", { n: num(dues.owing) })} />
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold">{tr("Sales, last 14 days", "বিক্রি, গত ১৪ দিন")}</h2>
            <button onClick={() => go("sales")} className="text-[12.5px] font-semibold text-neutral-500 hover:text-black">{tr("All sales", "সব বিক্রি")} →</button>
          </div>
          <div className="mt-5 flex h-44 items-end gap-1.5 sm:gap-2" role="img" aria-label={tr("Daily sales chart", "দৈনিক বিক্রির চার্ট")}>
            {s.days.map((x, i) => (
              <div key={i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                <span className="hidden text-[10.5px] font-semibold text-neutral-600 group-hover:block">{moneyShort(x.total)}</span>
                <div className={`w-full rounded-t-md transition-colors ${i === 13 ? "bg-brand" : "bg-neutral-900 group-hover:bg-neutral-600"}`} style={{ height: `${Math.max(2, (x.total / max) * 100)}%` }} title={`${date(x.d.toISOString())}: ${money(x.total)}`} />
                <span className="text-[10px] text-neutral-500">{num(Number(dayKey(x.d).slice(8)))}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white">
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-[15px] font-bold">{tr("Top products, 30 days", "সেরা পণ্য, ৩০ দিন")}</h2>
          </div>
          {s.top.length === 0 ? <p className="px-5 py-8 text-center text-[13px] text-neutral-500">{tr("No sales yet", "এখনও বিক্রি নেই")}</p> : (
            <ul className="mt-2 divide-y divide-neutral-100">
              {s.top.map(([id, v], i) => {
                const p = db.products.find(x => x.id === id);
                return (
                  <li key={id}>
                    <button onClick={() => go(`products/${p?.parentId ?? id}`)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-neutral-50">
                      <span className="w-4 text-[11px] font-mono text-neutral-400">{num(i + 1)}</span>
                      <ProductThumb src={p?.img} name={p?.nameEn ?? "?"} size={36} className="rounded-lg" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{productName(db, p, bn)}</span><span className="text-[11.5px] text-neutral-500">{tr("{n} sold", "{n}টি বিক্রি", { n: num(v.qty) })}</span></span>
                      <span className="text-[13px] font-semibold tabular-nums">{moneyShort(v.revenue)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-neutral-200 bg-white lg:col-span-1">
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-[15px] font-bold">{tr("Low stock", "কম স্টক")}</h2>
            <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${low.length ? "bg-amber-100 text-amber-800" : "bg-neutral-100 text-neutral-500"}`}>{num(low.length)}</span>
          </div>
          {low.length === 0 ? <p className="px-5 py-8 text-center text-[13px] text-neutral-500">{tr("Everything is above its reorder level", "সব পণ্য রি-অর্ডার লেভেলের উপরে")}</p> : (
            <ul className="mt-2 divide-y divide-neutral-100">
              {low.slice(0, 6).map(x => (
                <li key={x.product.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{productName(db, x.product, bn)}</span><span className="text-[11.5px] text-neutral-500">{tr("Reorder at {n}", "{n} এ রি-অর্ডার", { n: num(x.product.reorderLevel ?? 0) })}</span></span>
                  <span className={`text-[13px] font-bold tabular-nums ${x.qty <= 0 ? "text-red-600" : "text-amber-700"}`}>{x.qty <= 0 ? tr("Out", "শেষ") : num(x.qty)}</span>
                </li>
              ))}
            </ul>
          )}
          {low.length > 0 && <div className="flex gap-2 px-5 pb-4 pt-2"><Button size="sm" variant="secondary" onClick={() => go("inventory")}>{tr("View all", "সব দেখুন")}</Button><Button size="sm" variant="ghost" icon="purchases" onClick={() => go("purchases/new")}>{tr("Reorder", "অর্ডার করুন")}</Button></div>}
        </section>

        {exp.length > 0 ? (
          <section className="rounded-2xl border border-neutral-200 bg-white">
            <div className="flex items-center justify-between px-5 pt-5">
              <h2 className="text-[15px] font-bold">{tr("Expiring soon", "শীঘ্রই মেয়াদ শেষ")}</h2>
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11.5px] font-bold text-red-700">{num(exp.length)}</span>
            </div>
            <ul className="mt-2 divide-y divide-neutral-100">
              {exp.slice(0, 6).map(x => {
                const p = db.products.find(y => y.id === x.batch.productId);
                return (
                  <li key={x.batch.id} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{productName(db, p, bn)}</span><span className="font-mono text-[11.5px] text-neutral-500">{x.batch.batchNo} · {num(x.qty)}</span></span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold ${x.state === "expired" ? "bg-red-600 text-white" : "bg-amber-100 text-amber-800"}`}>{x.state === "expired" ? tr("Expired", "মেয়াদোত্তীর্ণ") : date(x.batch.expiryDate)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="px-5 pb-4 pt-2"><Button size="sm" variant="secondary" onClick={() => go("inventory/batches")}>{tr("Batch register", "ব্যাচ রেজিস্টার")}</Button></div>
          </section>
        ) : null}

        <section className={`rounded-2xl border border-neutral-200 bg-white ${exp.length ? "" : "lg:col-span-2"}`}>
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-[15px] font-bold">{tr("Recent sales", "সাম্প্রতিক বিক্রি")}</h2>
            <button onClick={() => go("sales")} className="text-[12.5px] font-semibold text-neutral-500 hover:text-black">{tr("View all", "সব দেখুন")} →</button>
          </div>
          {s.recent.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-neutral-100"><Icon name="receipt" size={18} /></span>
              <p className="mt-2 text-[13px] text-neutral-500">{tr("Your sales will show here", "আপনার বিক্রি এখানে দেখাবে")}</p>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-neutral-100">
              {s.recent.map(x => {
                const c = db.customers.find(y => y.id === x.customerId);
                return (
                  <li key={x.id}>
                    <button onClick={() => go(`sales/${x.id}`)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-neutral-50">
                      <Avatar src={c?.avatar} name={c?.nameEn ?? "W"} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-[12.5px] font-semibold">{x.invoiceNo}</span>
                        <span className="block truncate text-[11.5px] text-neutral-500">{c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Walk-in", "সাধারণ")} · {x.payments.map(p => tenderLabel(p.method, bn)).join(" + ")}</span>
                      </span>
                      <span className="text-right"><span className="block text-[13px] font-semibold tabular-nums">{money(x.total)}</span><span className="text-[11px] text-neutral-500">{date(x.createdAt, true)}</span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
