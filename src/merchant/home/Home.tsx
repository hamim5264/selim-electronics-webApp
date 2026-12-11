// Merchant Home: today at a glance, what needs attention, quick actions, 14-day sales, top products,
// low stock, expiring batches and recent sales. Everything is computed from the shop db.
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
import Icon from "../../ui/Icon";
import { Page, productName, useMerchantNav } from "../kit";
import { tenderLabel } from "../sales/Receipt";
import { useActor, useRoleCan, NAV_PERMISSION } from "../access";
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
    // compare with yesterday up to the same time, so the morning doesn't read as "-100%"
    const yByNow = y.filter(x => new Date(x.createdAt).getTime() <= now.getTime() - DAY);
    const span = (from: number, to: number) => sum(sales.filter(x => { const t0 = new Date(x.createdAt).getTime(); return t0 > now.getTime() - from * DAY && t0 <= now.getTime() - to * DAY; }));
    return {
      today: sum(t), count: t.length, yesterday: sum(y), yByNow: sum(yByNow), profit: profit(t), days, recent: sales.slice(0, 6),
      last14: span(14, 0), prev14: span(28, 14),
      top: [...top.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5),
    };
  }, [db, branchIds.join(), now.toDateString()]); // eslint-disable-line react-hooks/exhaustive-deps
  const dues = khataTotals(db);
  const overdue = useMemo(() => overdueCustomers(db, now).length, [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const vatAlert = useMemo(() => turnoverAlert(db, now), [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const low = useMemo(() => lowStock(db, branchIds).sort((a, b) => a.qty - b.qty), [db, branchIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const exp = useMemo(() => expiring(db, now, 60).filter(x => branchIds.includes(x.batch.branchId)), [db, branchIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...s.days.map(x => x.total));
  const delta = s.yByNow ? Math.round(((s.today - s.yByNow) / s.yByNow) * 100) : null;
  const trend14 = s.prev14 ? Math.round(((s.last14 - s.prev14) / s.prev14) * 100) : null;
  const margin = s.today ? Math.round((s.profit / s.today) * 100) : null;
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(now));
  const greet = h < 12 ? tr("Good morning", "শুভ সকাল") : h < 17 ? tr("Good afternoon", "শুভ অপরাহ্ন") : tr("Good evening", "শুভ সন্ধ্যা");
  const { member } = useActor();
  const roleCan = useRoleCan();
  const { can } = useEntitlement();
  const sees = (nav: string) => !NAV_PERMISSION[nav] || roleCan(NAV_PERMISSION[nav]);
  const firstName = (member?.name ?? tenant.ownerName ?? "").split(" ")[0];
  const shopName = bn ? db.settings.nameBn || tenant.nameBn : db.settings.nameEn || tenant.name;
  const longDate = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(now);
  const dayLabel = (d: Date) => new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { weekday: "narrow", timeZone: "Asia/Dhaka" }).format(d);

  // things that need the owner today: only the ones with something in them
  const orders = db.orders ?? [];
  const toConfirm = orders.filter(o => o.status === "new").length;
  const toShip = orders.filter(o => o.status === "confirmed" || o.status === "packed").length;
  const out = low.filter(x => x.qty <= 0).length;
  const pendingLeave = can("hr.leave") ? (db.hr?.leaves ?? []).filter(l => l.status === "pending").length : 0;
  const drawerClosed = can("pos.register_sessions") && !(db.sessions ?? []).some(x => x.status === "open" && branchIds.includes(x.branchId));
  type Todo = { id: string; icon: string; tone: "red" | "amber" | "plain"; title: string; sub: string; to: string; nav: string };
  const todos: Todo[] = ([
    toConfirm > 0 && { id: "confirm", icon: "orders", tone: "amber", title: tr(toConfirm === 1 ? "{n} new order to confirm" : "{n} new orders to confirm", "{n}টি নতুন অর্ডার নিশ্চিত করুন", { n: num(toConfirm) }), sub: tr("Call or check, then confirm to reserve stock", "যাচাই করে নিশ্চিত করলে স্টক রিজার্ভ হবে"), to: "orders", nav: "orders" },
    toShip > 0 && { id: "ship", icon: "truck", tone: "plain", title: tr(toShip === 1 ? "{n} order to pack and ship" : "{n} orders to pack and ship", "{n}টি অর্ডার প্যাক ও পাঠাতে হবে", { n: num(toShip) }), sub: tr("Book a courier from the order", "অর্ডার থেকেই কুরিয়ার বুক করুন"), to: "orders", nav: "orders" },
    drawerClosed && { id: "drawer", icon: "banknote", tone: "amber", title: tr("Cash drawer isn't open", "ক্যাশ ড্রয়ার খোলা হয়নি"), sub: tr("Count the opening cash before the first sale", "প্রথম বিক্রির আগে শুরুর ক্যাশ গুনে নিন"), to: "cash", nav: "cash" },
    low.length > 0 && { id: "stock", icon: "package", tone: out ? "red" : "amber", title: out ? tr(out === 1 ? "{n} product out of stock" : "{n} products out of stock", "{n}টি পণ্য স্টকে নেই", { n: num(out) }) : tr(low.length === 1 ? "{n} product running low" : "{n} products running low", "{n}টি পণ্যের স্টক কম", { n: num(low.length) }), sub: out && low.length > out ? tr("{n} more running low", "আরও {n}টির স্টক কম", { n: num(low.length - out) }) : tr("Reorder before you run out", "শেষ হওয়ার আগে অর্ডার দিন"), to: "inventory", nav: "inventory" },
    overdue > 0 && { id: "dues", icon: "wallet", tone: "red", title: tr(overdue === 1 ? "{n} customer overdue" : "{n} customers overdue", "{n} জন গ্রাহকের বাকি মেয়াদোত্তীর্ণ", { n: num(overdue) }), sub: tr("{a} owed in total · send a reminder", "মোট বাকি {a} · রিমাইন্ডার পাঠান", { a: moneyShort(dues.get) }), to: "khata", nav: "khata" },
    exp.length > 0 && { id: "expiry", icon: "clock", tone: exp.some(x => x.state === "expired") ? "red" : "amber", title: tr(exp.length === 1 ? "{n} batch expiring soon" : "{n} batches expiring soon", "{n}টি ব্যাচের মেয়াদ শেষ হচ্ছে", { n: num(exp.length) }), sub: tr("Sell first or return to the supplier", "আগে বিক্রি করুন বা সরবরাহকারীকে ফেরত দিন"), to: "inventory/batches", nav: "inventory" },
    pendingLeave > 0 && { id: "leave", icon: "calendar", tone: "plain", title: tr(pendingLeave === 1 ? "{n} leave request waiting" : "{n} leave requests waiting", "{n}টি ছুটির আবেদন অপেক্ষায়", { n: num(pendingLeave) }), sub: tr("Approve or reject", "অনুমোদন বা বাতিল করুন"), to: "staff/leave", nav: "staff" },
  ].filter(Boolean) as Todo[]).filter(x => sees(x.nav));
  const actions = ([
    { icon: "pos", label: tr("New sale", "নতুন বিক্রি"), to: "pos", nav: "pos" },
    { icon: "plus", label: tr("Add product", "পণ্য যোগ"), to: "products/new", nav: "products" },
    can("orders.inbox") && { icon: "orders", label: tr("New order", "নতুন অর্ডার"), to: "orders/new", nav: "orders" },
    { icon: "purchases", label: tr("Receive stock", "মাল গ্রহণ"), to: "purchases/receive", nav: "purchases" },
    { icon: "book", label: tr("Collect due", "বাকি আদায়"), to: "khata", nav: "khata" },
    can("expenses.core") && { icon: "expenses", label: tr("Add expense", "খরচ লিখুন"), to: "expenses", nav: "expenses" },
  ].filter(Boolean) as { icon: string; label: string; to: string; nav: string }[]).filter(x => sees(x.nav));
  const TONE = { red: "bg-red-50 text-red-600", amber: "bg-amber-50 text-amber-700", plain: "bg-neutral-100 text-black" };

  return (
    <Page title={`${greet}${firstName ? `, ${firstName}` : ""}`} subtitle={`${longDate} · ${shopName}`}
      actions={<>
        {sees("products") && <Button variant="secondary" icon="plus" onClick={() => go("products/new")}>{tr("Add product", "পণ্য যোগ")}</Button>}
        {sees("pos") && <Button icon="zap" onClick={() => go("pos")}>{tr("New sale", "নতুন বিক্রি")}</Button>}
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

      <div className="grid gap-4 lg:grid-cols-5">
        {/* today at a glance */}
        <section className="flex flex-col rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6 lg:col-span-3" aria-label={tr("Today", "আজ")}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{tr("Today's sales", "আজকের বিক্রি")}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-2.5 py-1 text-[11.5px] font-semibold text-neutral-600"><span className="h-1.5 w-1.5 rounded-full bg-brand" />{tr("Live", "লাইভ")}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-1">
            <span className="text-[40px] font-bold leading-none tracking-tight text-black sm:text-[48px]">{money(s.today)}</span>
            <span className={`mb-1 inline-flex items-center gap-1 text-[13px] font-semibold ${delta === null ? "text-neutral-500" : delta >= 0 ? "text-cyan-700" : "text-red-600"}`}>
              {delta !== null && <Icon name={delta >= 0 ? "arrowUp" : "arrowDown"} size={13} />}
              {delta !== null ? tr("{n}% vs this time yesterday", "গতকাল এই সময়ের তুলনায় {n}%", { n: num(Math.abs(delta)) })
                : s.today ? tr("No sales by this time yesterday", "গতকাল এই সময়ে বিক্রি ছিল না")
                : s.yesterday ? tr("No sales yet · yesterday {a}", "এখনও বিক্রি নেই · গতকাল {a}", { a: moneyShort(s.yesterday) }) : tr("No sales yet today", "আজ এখনও বিক্রি নেই")}
            </span>
          </div>
          <div className="mt-auto pt-6"><dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-200 sm:grid-cols-4">
            {[
              { k: tr("Sales", "বিক্রি"), v: num(s.count), sub: s.count ? tr("Avg {a}", "গড় {a}", { a: moneyShort(Math.round(s.today / s.count)) }) : "—" },
              { k: tr("Gross profit", "মোট লাভ"), v: moneyShort(s.profit), sub: margin === null ? tr("Before expenses", "খরচের আগে") : tr("{n}% margin", "{n}% মার্জিন", { n: num(margin) }) },
              { k: tr("Customer dues", "গ্রাহকের বাকি"), v: moneyShort(dues.get), sub: tr("{n} customers", "{n} জন", { n: num(dues.owing) }), to: "khata" },
              { k: tr("Open orders", "চলমান অর্ডার"), v: num(toConfirm + toShip), sub: tr("{n} to confirm", "{n}টি নিশ্চিত বাকি", { n: num(toConfirm) }), to: "orders" },
            ].map(x => (
              <div key={x.k} className="bg-white">
                <button type="button" disabled={!x.to} onClick={() => x.to && go(x.to)} className="block w-full px-4 py-3 text-left enabled:hover:bg-neutral-50 disabled:cursor-default">
                  <dt className="text-[11.5px] font-medium text-neutral-500">{x.k}</dt>
                  <dd className="mt-0.5 text-[18px] font-bold tabular-nums tracking-tight">{x.v}</dd>
                  <dd className="truncate text-[11.5px] text-neutral-500">{x.sub}</dd>
                </button>
              </div>
            ))}
          </dl></div>
        </section>

        {/* needs attention */}
        <section className="flex flex-col rounded-3xl border border-neutral-200 bg-white lg:col-span-2" aria-label={tr("Needs your attention", "আপনার নজর দরকার")}>
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-[15px] font-bold">{tr("Needs your attention", "আপনার নজর দরকার")}</h2>
            {todos.length > 0 && <span className="rounded-full bg-black px-2 py-0.5 text-[11.5px] font-bold text-white">{num(todos.length)}</span>}
          </div>
          {todos.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand/15 text-cyan-800"><Icon name="checkCircle" size={20} /></span>
              <p className="mt-2 text-[14px] font-semibold">{tr("All clear", "সব ঠিক আছে")}</p>
              <p className="text-[12.5px] text-neutral-500">{tr("Nothing needs you right now.", "এই মুহূর্তে কিছু করার নেই।")}</p>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-neutral-100 pb-2">
              {todos.slice(0, 5).map(x => (
                <li key={x.id}>
                  <button type="button" onClick={() => go(x.to)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-neutral-50">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONE[x.tone]}`}><Icon name={x.icon} size={16} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{x.title}</span>
                      <span className="block truncate text-[12px] text-neutral-500">{x.sub}</span>
                    </span>
                    <Icon name="chevronRight" size={15} className="text-neutral-400" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* quick actions */}
      {actions.length > 0 && (
        <nav aria-label={tr("Quick actions", "দ্রুত কাজ")} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {actions.map(a => (
            <button key={a.to + a.label} type="button" onClick={() => go(a.to)} className="flex flex-col items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-2 py-3.5 text-center transition-colors hover:border-black">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100 text-black"><Icon name={a.icon} size={18} /></span>
              <span className="text-[12.5px] font-semibold leading-tight">{a.label}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold">{tr("Sales, last 14 days", "বিক্রি, গত ১৪ দিন")}</h2>
              <p className="mt-0.5 text-[12.5px] text-neutral-500">
                <b className="text-black">{moneyShort(s.last14)}</b>
                {trend14 !== null && <span className={trend14 >= 0 ? "text-cyan-700" : "text-red-600"}> · {trend14 >= 0 ? "↑" : "↓"} {num(Math.abs(trend14))}% {tr("vs the 14 days before", "আগের ১৪ দিনের তুলনায়")}</span>}
              </p>
            </div>
            <button onClick={() => go("sales")} className="text-[12.5px] font-semibold text-neutral-500 hover:text-black">{tr("All sales", "সব বিক্রি")} →</button>
          </div>
          <div className="mt-5 flex h-44 items-end gap-1.5 sm:gap-2" role="img" aria-label={tr("Daily sales chart", "দৈনিক বিক্রির চার্ট")}>
            {s.days.map((x, i) => (
              <div key={i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                <span className="hidden text-[10.5px] font-semibold text-neutral-600 group-hover:block">{moneyShort(x.total)}</span>
                <div className={`w-full rounded-t-md transition-colors ${i === 13 ? "bg-brand" : "bg-neutral-900 group-hover:bg-neutral-600"}`} style={{ height: `${Math.max(2, (x.total / max) * 100)}%` }} title={`${date(x.d.toISOString())}: ${money(x.total)}`} />
                <span className={`text-[10px] ${i === 13 ? "font-bold text-black" : "text-neutral-500"}`}>{i === 13 ? tr("Today", "আজ") : <><span className="block text-center text-neutral-400">{dayLabel(x.d)}</span>{num(Number(dayKey(x.d).slice(8)))}</>}</span>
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
