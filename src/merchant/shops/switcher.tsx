// Somebody who works at more than one shop moves between them without signing out: from the shop's name, or from their
// own menu. Not at a shared till (it belongs to one shop) and not for support.
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { MembershipView } from "@devengine/contracts/auth";
import { useShopSessionIfAny } from "../../api/shopSession";
import { supportSessionId } from "../../api/supportMode";
import { tillMode } from "../../api/till";
import { useOutbox } from "../../data/shop/outbox";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import { useConfirm } from "../../ui/Confirm";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";

type Switch = { shops: MembershipView[]; /** shows the list */ ask: () => void; open: (slug: string) => Promise<void> };
const Ctx = createContext<Switch | null>(null);
/** null: there is nothing to switch to. */
export const useShopSwitch = () => useContext(Ctx);

export function ShopSwitchProvider({ onOpenShop, onSeeAll, children }: { onOpenShop?: (slug: string) => void; onSeeAll: () => void; children: React.ReactNode }) {
  const { tr, num } = useLocale();
  const t = useShopTenant(), session = useShopSessionIfAny(), confirm = useConfirm();
  const [asking, setAsking] = useState(false);
  const waiting = useOutbox(t).rows.length, mine = session?.me?.memberships;
  const open = useCallback(async (slug: string) => {
    if (slug === t.slug || !onOpenShop) return setAsking(false);
    if (waiting && !(await confirm({ title: tr("Some sales aren't sent yet", "কিছু বিক্রি এখনো পাঠানো হয়নি"), body: tr(`${num(waiting)} sales made without internet wait on this device. They are kept, and go out when you open this shop again.`, `ইন্টারনেট ছাড়া করা ${num(waiting)}টি বিক্রি এই ডিভাইসে আছে। এগুলো থাকবে, এই দোকান আবার খুললে চলে যাবে।`), confirmLabel: tr("Switch anyway", "তবুও বদলান") }))) return;
    setAsking(false);
    onOpenShop(slug);
  }, [t.slug, waiting, onOpenShop, confirm, tr, num]);
  const value = useMemo<Switch | null>(() => (onOpenShop && mine && mine.length > 1 && !tillMode() && !supportSessionId ? { shops: mine, ask: () => setAsking(true), open } : null), [onOpenShop, mine, open]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {value && (
        <Sheet open={asking} onClose={() => setAsking(false)} title={tr("Your shops", "আপনার দোকান")}>
          <ul className="space-y-1.5">
            {value.shops.map(s => (
              <li key={s.tenantId}>
                <button onClick={() => void open(s.slug)} aria-current={s.slug === t.slug ? "true" : undefined} className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left ${s.slug === t.slug ? "border-black" : "border-neutral-200 hover:border-black"}`}>
                  <Avatar src={s.logo} name={s.name} size={36} square />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-black">{s.name}</span>
                  {s.slug === t.slug ? <Icon name="check" size={16} className="text-brand-deep" /> : <Icon name="chevronRight" size={15} className="text-neutral-400" />}
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => { setAsking(false); onSeeAll(); }} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-[13.5px] font-semibold text-black hover:bg-neutral-50"><Icon name="grid" size={15} />{tr("All my shops today", "সব দোকানের আজকের হিসাব")}</button>
        </Sheet>
      )}
    </Ctx.Provider>
  );
}
