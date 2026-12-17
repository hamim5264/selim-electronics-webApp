// Home in connected mode: today's sales, the khata and what was spent, then products, stock and purchases.
import { useMemo } from "react";
import { useOrders } from "../../data/shop/useOrders";
import { useServerSales } from "../../data/shop/useSales";
import { dhakaDay } from "../sales/ServerSalesList";
import { SaleStatusBadge } from "../sales/shared";
import { khataTotals, overdueCustomers } from "../../data/shop/ledger";
import { useExpenses, useKhataOverview } from "../../data/shop/useMoney";
import { dhakaToday } from "../money/shared";
import { useTurnoverAlert } from "../../data/shop/useReports";
import { avgCost, expiring, lowStock, onHand } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import { mockNow } from "../../data/mock/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { NAV_PERMISSION, useActor, useCan, useRoleAllows, useSeesCost } from "../access";
import { isStocked } from "../inventory/shared";
import { InstallHint } from "../install/InstallApp";
import { inMenu } from "@devengine/core/menu";
import { Card, Page, productName, useMerchantNav, useWritable } from "../kit";

type Todo = { icon: string; red?: boolean; title: string; sub: string; to: string };

export default function ConnectedHome() {
  const { tr, bn, num, money, moneyShort, date } = useLocale();
  const { go, branchId, branches } = useMerchantNav();
  const { member } = useActor();
  const allows = useRoleAllows();
  const seesCost = useSeesCost();
  const writable = useWritable();
  const db = useShop(d => d);
  const ids = useMemo(() => (branchId === "all" ? branches.map(b => b.id) : [branchId]), [branchId, branches]);
  const now = mockNow();
  const menu = db.settings.menu;
  /** may be seen, and the owner didn't put it away */
  const sees = (nav: string) => allows(NAV_PERMISSION[nav]) && inMenu(menu, nav);
  const shown = (x: { to: string; part?: string }) => inMenu(menu, x.part ?? x.to.split("/")[0]);

  const seesSales = sees("sales");
  const today = useServerSales(seesSales ? { from: dhakaDay(new Date()), branchId: branchId === "all" ? undefined : branchId, limit: 6 } : null);
  const sum = today.summary;
  const all = allows("sales.view_all");

  const can = useCan();
  const seesKhata = can("khata.view") && inMenu(menu, "khata"), seesExpenses = can("expenses.view"), seesPayables = can("suppliers.view") && inMenu(menu, "suppliers");
  const seesOrders = can("orders.view") && inMenu(menu, "orders");
  const orders = useOrders(seesOrders ? { limit: 1 } : null).summary.counts;
  const vat = useTurnoverAlert(can("reports.view"));
  const khata = useKhataOverview(seesKhata);
  const day = dhakaToday(now);
  const spending = useExpenses(day, seesExpenses);
  const dues = khataTotals(db);
  const overdue = useMemo(() => (seesKhata && khata.ready ? overdueCustomers(db, new Date()) : []), [db, seesKhata, khata.ready]);
  const spent = db.expenses.filter(e => !e.voidedAt && ids.includes(e.branchId) && dhakaToday(new Date(e.at)) === day).reduce((t, e) => t + e.amount, 0);
  const owed = db.suppliers.reduce((t, x) => t + Math.max(0, x.payable), 0);
  const moneyCards = [seesKhata, seesKhata, seesExpenses, seesPayables].filter(Boolean).length;

  const s = useMemo(() => {
    const items = db.products.filter(isStocked);
    let value = 0;
    for (const p of items) for (const b of ids) value += Math.max(0, onHand(db, p.id, b)) * avgCost(db, p.id, b, p.cost);
    return {
      products: db.products.filter(p => !p.archivedAt && !p.parentId).length, value,
      low: lowStock(db, ids).sort((a, b) => a.qty - b.qty),
      exp: expiring(db, now, 60).filter(x => ids.includes(x.batch.branchId)),
      toReceive: db.purchaseOrders.filter(o => ids.includes(o.branchId) && (o.status === "ordered" || o.status === "partially_received")).length,
      arriving: db.transfers.filter(t => ids.includes(t.toBranchId) && t.status === "sent").length,
      counts: db.counts.filter(c => ids.includes(c.branchId) && c.status === "submitted").length,
    };
  }, [db, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const out = s.low.filter(x => x.qty <= 0).length;
  const todos: Todo[] = [
    !!vat && { part: "vat", icon: "receipt", red: vat.level === "over", title: vat.level === "over" ? tr("12 months of sales passed {t}", "১২ মাসের বিক্রি {t} পেরিয়েছে", { t: moneyShort(vat.threshold) }) : tr("12 months of sales are close to {t}", "১২ মাসের বিক্রি {t}-এর কাছাকাছি", { t: moneyShort(vat.threshold) }), sub: tr("A VAT limit: talk to your accountant", "ভ্যাটের সীমা: হিসাবরক্ষকের সাথে কথা বলুন"), to: "reports/vat" },
    !!sum?.flagged && { icon: "alertCircle", red: true, title: tr(sum.flagged === 1 ? "{n} offline sale to check" : "{n} offline sales to check", "{n}টি অফলাইন বিক্রি দেখা দরকার", { n: num(sum.flagged) }), sub: tr("Stock or price was different when they arrived", "পৌঁছানোর সময় স্টক বা দাম আলাদা ছিল"), to: "sales" },
    !!orders.new && { icon: "orders", red: true, title: tr(orders.new === 1 ? "1 online order to confirm" : "{n} online orders to confirm", "{n}টি অনলাইন অর্ডার কনফার্ম বাকি", { n: num(orders.new) }), sub: tr("Call the customer, then confirm", "গ্রাহককে ফোন করে কনফার্ম করুন"), to: "orders" },
    (orders.confirmed ?? 0) + (orders.packed ?? 0) > 0 && { icon: "truck", title: tr("{n} online orders to ship", "{n}টি অনলাইন অর্ডার পাঠাতে হবে", { n: num((orders.confirmed ?? 0) + (orders.packed ?? 0)) }), sub: tr("Pack them and book a courier", "প্যাক করে কুরিয়ার বুক করুন"), to: "orders" },
    overdue.length > 0 && { icon: "book", red: true, title: tr(overdue.length === 1 ? "1 overdue khata" : "{n} overdue khatas", "{n} জনের বাকি মেয়াদোত্তীর্ণ", { n: num(overdue.length) }), sub: tr("{a} older than {d} days: remind them", "{a}, {d} দিনের বেশি পুরোনো: মনে করান", { a: money(overdue.reduce((t, o) => t + o.customer.due, 0)), d: num(db.settings.khata.overdueDays) }), to: "khata" },
    s.low.length > 0 && sees("inventory") && { icon: "package", red: out > 0, title: tr(s.low.length === 1 ? "1 product low or out of stock" : "{n} products low or out of stock", "{n}টি পণ্যের স্টক কম বা শেষ", { n: num(s.low.length) }), sub: tr("Reorder before you run out", "শেষ হওয়ার আগে অর্ডার দিন"), to: "inventory" },
    s.exp.length > 0 && sees("inventory") && { icon: "clock", red: s.exp.some(x => x.state === "expired"), title: tr("{n} batches expiring within 60 days", "৬০ দিনে {n}টি ব্যাচের মেয়াদ শেষ", { n: num(s.exp.length) }), sub: tr("First one: {d}", "প্রথমটি: {d}", { d: date(s.exp[0].batch.expiryDate) }), to: "inventory/batches" },
    s.toReceive > 0 && sees("purchases") && { icon: "purchases", title: tr(s.toReceive === 1 ? "1 purchase order to receive" : "{n} purchase orders to receive", "{n}টি ক্রয় অর্ডার গ্রহণ বাকি", { n: num(s.toReceive) }), sub: tr("Receive the goods when they arrive", "পণ্য এলে গ্রহণ করুন"), to: "purchases" },
    s.arriving > 0 && sees("inventory") && { icon: "truck", title: tr("{n} transfers on the way", "{n}টি ট্রান্সফার পথে", { n: num(s.arriving) }), sub: tr("Check and receive them at the branch", "শাখায় মিলিয়ে গ্রহণ করুন"), to: "inventory/transfers" },
    s.counts > 0 && allows("stock.count.approve") && { icon: "checkCircle", title: tr("{n} stock counts to approve", "{n}টি স্টক গণনা অনুমোদন বাকি", { n: num(s.counts) }), sub: tr("Approving posts the differences", "অনুমোদন করলে পার্থক্য পোস্ট হবে"), to: "inventory/counts" },
  ].filter(x => !!x && shown(x)) as Todo[];
  const actions = [
    allows("pos.create") && { icon: "pos", label: tr("New sale", "নতুন বিক্রি"), to: "pos" },
    can("orders.create", { write: true }) && { icon: "orders", label: tr("New order", "নতুন অর্ডার"), to: "orders/new" },
    can("khata.write", { write: true }) && { icon: "book", label: tr("Collect due", "বাকি আদায়"), to: "khata" },
    allows("products.create") && { icon: "plus", label: tr("Add product", "পণ্য যোগ"), to: "products/new" },
    allows("products.create") && { icon: "arrowUp", label: tr("Bring old data", "পুরোনো ডেটা আনুন"), to: can("catalog.bulk_import") ? "moving" : "products/import", part: "products" },
    allows("purchases.create") && { icon: "purchases", label: tr("Receive stock", "মাল গ্রহণ"), to: "purchases/receive" },
    allows("stock.adjust") && { icon: "inventory", label: tr("Adjust stock", "স্টক সমন্বয়"), to: "inventory/adjustments" },
  ].filter(x => typeof x === "object" && shown(x)) as { icon: string; label: string; to: string }[];
  const name = member?.name.split(" ")[0] ?? "";

  return (
    <Page title={name ? tr("Hello, {n}", "স্বাগতম, {n}", { n: name }) : tr("Home", "হোম")} subtitle={tr("Your shop today", "আজকের দোকান")}>
      <InstallHint />
      {s.products === 0 && sees("products") ? (
        <Card>
          <div className="py-6 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="products" size={22} /></span>
            <h2 className="mt-4 text-[20px] font-bold">{allows("products.create") ? tr("Start with your products", "পণ্য দিয়ে শুরু করুন") : tr("No products yet", "এখনো পণ্য নেই")}</h2>
            <p className="mx-auto mt-1 max-w-md text-[13.5px] text-neutral-600">{allows("products.create") ? tr("Add them one by one with their opening stock, or import a list from Excel or Google Sheets.", "শুরুর স্টকসহ একটি একটি করে যোগ করুন, অথবা Excel বা Google Sheets থেকে তালিকা আনুন।") : tr("The owner or a manager adds them. Then you can sell.", "মালিক বা ম্যানেজার যোগ করবেন। তারপর বিক্রি করা যাবে।")}</p>
            {writable && allows("products.create") && <div className="mt-5 flex flex-wrap justify-center gap-2"><Button icon="plus" onClick={() => go("products/new")}>{tr("Add a product", "পণ্য যোগ")}</Button><Button variant="secondary" icon="arrowUp" onClick={() => go("products/import")}>{tr("Import a list", "তালিকা ইমপোর্ট")}</Button></div>}
          </div>
        </Card>
      ) : (
        <>
        {seesSales && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={all ? tr("Sales today", "আজকের বিক্রি") : tr("Your sales today", "আজ আপনার বিক্রি")} value={sum ? money(sum.total - sum.refunded) : "…"} icon="banknote" sub={sum?.refunded ? tr("after {a} returned", "{a} ফেরতের পর", { a: money(sum.refunded) }) : undefined} />
            <StatCard label={tr("Invoices today", "আজকের চালান")} value={sum ? num(sum.count) : "…"} icon="receipt" />
            <StatCard label={tr("Average ticket", "গড় বিল")} value={sum ? money(sum.count ? Math.round(sum.total / sum.count / 100) * 100 : 0) : "…"} icon="tag" />
            <StatCard label={tr("Discounts today", "আজকের ছাড়")} value={sum ? money(sum.discount) : "…"} icon="gift" />
          </div>
        )}
        {moneyCards > 0 && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {seesKhata && <StatCard label={tr("You will get", "পাবেন")} value={money(dues.get)} icon="book" sub={tr(dues.owing === 1 ? "1 customer" : "{n} customers", "{n} জন গ্রাহক", { n: num(dues.owing) })} />}
            {seesKhata && <StatCard label={tr("Overdue", "মেয়াদোত্তীর্ণ")} value={khata.ready ? num(overdue.length) : "…"} icon="alertCircle" />}
            {seesExpenses && <StatCard label={tr("Expenses today", "আজকের খরচ")} value={spending.ready ? money(spent) : "…"} icon="expenses" />}
            {seesPayables && <StatCard label={tr("Owed to suppliers", "সরবরাহকারীর দেনা")} value={money(owed)} icon="suppliers" />}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {sees("products") && <StatCard label={tr("Products", "পণ্য")} value={num(s.products)} icon="products" />}
          {sees("inventory") && seesCost && <StatCard label={tr("Stock value", "স্টকের মূল্য")} value={moneyShort(s.value)} icon="wallet" />}
          {sees("inventory") && <StatCard label={tr("Low or out of stock", "স্টক কম বা শেষ")} value={num(s.low.length)} icon="alertCircle" />}
          {sees("purchases") && <StatCard label={tr("Orders to receive", "গ্রহণ বাকি")} value={num(s.toReceive)} icon="purchases" />}
        </div>
        </>
      )}
      {actions.length > 0 && s.products > 0 && (
        <nav aria-label={tr("Quick actions", "দ্রুত কাজ")} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
          {actions.map(a => (
            <button key={a.to} type="button" onClick={() => go(a.to)} className="flex flex-col items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-2 py-3.5 text-center hover:border-black">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100"><Icon name={a.icon} size={18} /></span>
              <span className="text-[12.5px] font-semibold leading-tight">{a.label}</span>
            </button>
          ))}
        </nav>
      )}
      {s.products > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={tr("Needs your attention", "আপনার নজর দরকার")}>
            {!todos.length ? <p className="py-6 text-center text-[13px] text-neutral-500">{tr("Nothing needs you right now.", "এই মুহূর্তে কিছু করার নেই।")}</p> : (
              <ul className="divide-y divide-neutral-100">
                {todos.map(x => (
                  <li key={x.title}><button type="button" onClick={() => go(x.to)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-neutral-50">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${x.red ? "bg-red-50 text-red-600" : "bg-neutral-100 text-black"}`}><Icon name={x.icon} size={16} /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{x.title}</span><span className="block truncate text-[12px] text-neutral-500">{x.sub}</span></span>
                    <Icon name="chevronRight" size={15} className="text-neutral-400" />
                  </button></li>
                ))}
              </ul>
            )}
          </Card>
          {seesSales && (
            <Card title={tr("Latest sales today", "আজকের সর্বশেষ বিক্রি")} actions={<Button size="sm" variant="ghost" onClick={() => go("sales")}>{tr("All sales", "সব বিক্রি")}</Button>}>
              {!today.rows.length ? <p className="py-6 text-center text-[13px] text-neutral-500">{today.loading ? tr("Loading…", "লোড হচ্ছে…") : today.error || tr("No sales yet today", "আজ এখনো বিক্রি নেই")}</p> : (
                <ul className="divide-y divide-neutral-100">
                  {today.rows.slice(0, 6).map(x => (
                    <li key={x.id}><button type="button" onClick={() => go(`sales/${x.id}`)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-neutral-50">
                      <span className="min-w-0 flex-1"><span className="block truncate font-mono text-[12.5px] font-semibold">{x.invoiceNo}</span><span className="block truncate text-[11.5px] text-neutral-500">{date(x.createdAt, true)} · {x.customerName || tr("Walk-in", "সাধারণ গ্রাহক")}</span></span>
                      {x.status !== "completed" && <SaleStatusBadge status={x.status} />}
                      <span className={`text-[13px] font-bold tabular-nums ${x.status === "void" ? "text-neutral-400 line-through" : ""}`}>{money(x.total)}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {sees("inventory") && (
            <Card title={tr("Low stock", "কম স্টক")}>
              {!s.low.length ? <p className="py-6 text-center text-[13px] text-neutral-500">{tr("Everything is above its reorder level", "সব পণ্য রি-অর্ডার লেভেলের উপরে")}</p> : (
                <ul className="divide-y divide-neutral-100">
                  {s.low.slice(0, 6).map(x => (
                    <li key={x.product.id} className="flex items-center gap-3 py-2.5">
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{productName(db, x.product, bn)}</span><span className="text-[11.5px] text-neutral-500">{tr("Reorder at {n}", "{n} এ রি-অর্ডার", { n: num(x.product.reorderLevel ?? 0) })}</span></span>
                      <span className={`text-[13px] font-bold tabular-nums ${x.qty <= 0 ? "text-red-600" : "text-amber-700"}`}>{x.qty <= 0 ? tr("Out", "শেষ") : num(x.qty)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      )}
    </Page>
  );
}
