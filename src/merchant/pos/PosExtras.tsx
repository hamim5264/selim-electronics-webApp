// Phase D pieces of the till: the coupon dialog, the closed-register banner and the offers list in the cart.
import { useEffect, useState } from "react";
import type { AppliedPromo } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import type { PosCart } from "./usePosCart";

export function CouponDialog({ open, cart, onClose }: { open: boolean; cart: PosCart; onClose: () => void }) {
  const { tr } = useLocale();
  const [code, setCode] = useState(cart.coupon);
  useEffect(() => { if (open) setCode(cart.coupon); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = cart.priced.coupon;
  const apply = () => cart.setCoupon(code);
  return (
    <Dialog open={open} onClose={onClose} title={tr("Coupon code", "কুপন কোড")} size="sm"
      footer={<>
        {cart.coupon && <Button variant="ghost" onClick={() => { cart.setCoupon(""); setCode(""); }}>{tr("Remove", "সরান")}</Button>}
        <Button variant="secondary" onClick={onClose}>{tr("Done", "ঠিক আছে")}</Button>
        <Button disabled={!code.trim()} onClick={apply}>{tr("Apply", "প্রয়োগ")}</Button>
      </>}>
      <div className="space-y-3">
        <input autoFocus value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} onKeyDown={e => { if (e.key === "Enter") apply(); }}
          aria-label={tr("Coupon code", "কুপন কোড")} placeholder="EID10" className="h-12 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[17px] font-semibold uppercase tracking-wider focus:border-black focus:outline-none" />
        {cart.coupon && state && (
          state.valid
            ? <p className="flex items-center gap-1.5 text-[13px] font-semibold text-cyan-700"><Icon name="checkCircle" size={15} />{tr(`${state.code} applied`, `${state.code} প্রয়োগ হয়েছে`)}</p>
            : <p className="flex items-center gap-1.5 text-[13px] font-semibold text-red-600"><Icon name="alertCircle" size={15} />{state.reason ?? tr("Not valid", "বৈধ নয়")}</p>
        )}
        <p className="text-[12px] text-neutral-500">{tr("The offer is checked again when the sale completes.", "বিক্রি সম্পন্ন করার সময় আবার যাচাই হবে।")}</p>
      </div>
    </Dialog>
  );
}

/** Shown above the product grid when the plan needs a session and this register has none open. */
export function SessionBanner({ registerName, onOpen, disabled }: { registerName: string; onOpen: () => void; disabled?: boolean }) {
  const { tr } = useLocale();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black px-3.5 py-2.5 text-[13px] text-white">
      <Icon name="lock" size={15} className="text-brand" />
      <span className="min-w-0 flex-1">{tr(`${registerName} is closed. Count the opening float to start selling.`, `${registerName} বন্ধ। বিক্রি শুরু করতে শুরুর ক্যাশ গুনুন।`)}</span>
      <Button size="sm" variant="brand" icon="banknote" disabled={disabled} onClick={onOpen}>{tr("Open register", "রেজিস্টার খুলুন")}</Button>
    </div>
  );
}

/** Offers that the engine applied, listed under the discount row (dark panel). */
export function PromoLines({ promos }: { promos: AppliedPromo[] }) {
  const { money } = useLocale();
  if (!promos.length) return null;
  return (
    <>
      {promos.map(p => (
        <div key={p.id} className="flex items-center justify-between pl-3 text-[12px]">
          <dt className="flex min-w-0 items-center gap-1.5 text-brand"><Icon name="sparkle" size={12} /><span className="truncate">{p.name}</span></dt>
          <dd className="shrink-0 font-medium text-brand">− {money(p.amount)}</dd>
        </div>
      ))}
    </>
  );
}
