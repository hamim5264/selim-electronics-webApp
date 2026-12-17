// "All my shops": today's sales, dues and what needs attention in each shop of one person.
import type { MyShop } from "@devengine/contracts/open-data";
import { myShops } from "../../data/shop/ownData";
import { useShopTenant } from "../../data/shop/store";
import { useRemote } from "../../data/shop/useRemote";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { StatCard, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { ErrorState, Skeleton } from "../../ui/States";
import { Page } from "../kit";
import { useShopSwitch } from "./switcher";

export default function MyShops() {
  const { tr, bn, money, num } = useLocale();
  const t = useShopTenant(), change = useShopSwitch();
  const list = useRemote("my-shops", myShops), shops = list.data ?? [];
  const seen = shops.filter(s => s.today), total = seen.reduce((a, s) => a + s.today!.total, 0), count = seen.reduce((a, s) => a + s.today!.count, 0), due = shops.reduce((a, s) => a + (s.dues?.get ?? 0), 0);
  return (
    <Page title={tr("All my shops", "আমার সব দোকান")} subtitle={tr("Today, in every shop you work at", "আপনার প্রতিটি দোকানের আজকের হিসাব")}
      actions={<Button variant="secondary" icon="rotateCcw" loading={list.loading && !!list.data} onClick={() => void list.reload()}>{tr("Refresh", "নতুন করে দেখুন")}</Button>}>
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={() => void list.reload()} />
        : !list.data ? <div className="grid gap-3 md:grid-cols-2">{[0, 1].map(i => <Skeleton key={i} className="h-44 w-full" />)}</div>
        : (
          <>
            {seen.length > 1 && (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <StatCard label={tr("Sales today, all shops", "আজকের বিক্রি, সব দোকান")} value={money(total)} icon="banknote" />
                <StatCard label={tr("Invoices today", "আজকের চালান")} value={num(count)} icon="receipt" />
                <StatCard label={tr("You will get", "পাবেন")} value={money(due)} icon="book" />
              </div>
            )}
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {shops.map(s => <li key={s.tenantId}><ShopCard s={s} here={s.slug === t.slug} name={bn ? s.nameBn : s.name} onOpen={change && s.slug !== t.slug ? () => void change.open(s.slug) : undefined} /></li>)}
            </ul>
          </>
        )}
    </Page>
  );
}

function ShopCard({ s, here, name, onOpen }: { s: MyShop; here: boolean; name: string; onOpen?: () => void }) {
  const { tr, money, num } = useLocale();
  const row = (label: string, value: React.ReactNode, strong = false) => <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]"><dt className="text-neutral-500">{label}</dt><dd className={`tabular-nums ${strong ? "text-[17px] font-bold text-black" : "font-semibold text-neutral-800"}`}>{value}</dd></div>;
  const alerts = s.alerts ? [
    s.alerts.newOrders && { icon: "orders", text: tr(`${num(s.alerts.newOrders)} new orders`, `${num(s.alerts.newOrders)}টি নতুন অর্ডার`) },
    s.alerts.lowStock && { icon: "package", text: tr(`${num(s.alerts.lowStock)} products low`, `${num(s.alerts.lowStock)}টি পণ্য কম`) },
    s.alerts.unread && { icon: "bell", text: tr(`${num(s.alerts.unread)} unread notices`, `${num(s.alerts.unread)}টি নতুন নোটিফিকেশন`) },
  ].filter(x => typeof x === "object" && x !== null) as { icon: string; text: string }[] : [];
  return (
    <section className="flex h-full flex-col rounded-2xl border border-neutral-200 bg-white p-4">
      <header className="flex items-center gap-3">
        <Avatar src={s.logo} name={name} size={40} square />
        <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-bold text-black">{name}</span><span className="block truncate text-[12px] text-neutral-500">{tr(s.role, s.roleBn || s.role)}</span></span>
        {s.mode !== "full" && <StatusBadge tone={s.mode === "locked" ? "danger" : "warning"}>{s.mode === "locked" ? tr("Suspended", "স্থগিত") : tr("Read-only", "শুধু দেখা")}</StatusBadge>}
      </header>
      <div className="mt-3 flex-1 border-t border-neutral-100 pt-2">
        {s.today ? (
          <dl>
            {row(tr("Sales today", "আজকের বিক্রি"), money(s.today.total), true)}
            {row(tr("Yesterday", "গতকাল"), money(s.today.yesterday))}
            {row(tr("Invoices today", "আজকের চালান"), num(s.today.count))}
            {s.dues && row(tr("You will get", "পাবেন"), `${money(s.dues.get)} (${num(s.dues.customers)})`)}
          </dl>
        ) : <p className="py-3 text-[13px] text-neutral-500">{s.mode === "locked" ? tr("No figures while the shop is suspended.", "দোকান স্থগিত থাকলে হিসাব দেখা যায় না।") : tr("Your role here doesn't show the figures.", "এই দোকানে আপনার রোলে হিসাব দেখা যায় না।")}</p>}
        {alerts.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{alerts.map(a => <li key={a.text} className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1 text-[12px] font-medium text-neutral-800"><Icon name={a.icon} size={12} />{a.text}</li>)}</ul>}
      </div>
      <div className="mt-3">{here ? <p className="py-2 text-center text-[12.5px] font-semibold text-neutral-500">{tr("You are here", "আপনি এখানে আছেন")}</p> : onOpen && <Button block variant="secondary" onClick={onOpen}>{tr("Open this shop", "এই দোকান খুলুন")}</Button>}</div>
    </section>
  );
}
