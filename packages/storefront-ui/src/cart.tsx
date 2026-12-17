"use client";
import { useEffect } from "react";
import { useLocale } from "./locale";
import { A, EmptyBox, H1, IssueNote, ProductImage, QtyStepper, Shell, Spinner, btn, btn2, nameOf } from "./parts";
import { useStore } from "./store";

/** What stands where a cart can't be shown yet. null = show the cart. */
export function useCartGate(): React.ReactNode {
  const { cart, cartReady, lines, cartError, needLines, recheck } = useStore();
  const { tr } = useLocale();
  useEffect(() => { needLines(); }, [needLines]);
  if (!cartReady) return <Shell narrow><Spinner label={tr("Loading", "লোড হচ্ছে")} /></Shell>;
  if (!cart.length) return <Shell narrow><EmptyBox icon="shoppingCart" title={tr("Your cart is empty", "কার্ট খালি")} action={<A to="products" className={btn}>{tr("Start shopping", "কেনাকাটা শুরু করুন")}</A>} /></Shell>;
  if (lines) return null;
  if (cartError) return <Shell narrow><EmptyBox icon="alertCircle" title={tr("Your cart didn't load", "কার্ট লোড হয়নি")} text={cartError} action={<button className={btn2} onClick={recheck}>{tr("Try again", "আবার চেষ্টা")}</button>} /></Shell>;
  return <Shell narrow><Spinner label={tr("Checking prices", "দাম দেখা হচ্ছে")} /></Shell>;
}

export function CartPage() {
  const { lines, setQty, go } = useStore();
  const { tr, bn, money } = useLocale();
  const gate = useCartGate();
  if (gate || !lines) return gate;
  const subtotal = lines.reduce((t, l) => t + l.unitPrice * l.qty, 0);
  return (
    <Shell>
      <H1>{tr("Your cart", "আপনার কার্ট")}</H1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <ul className="divide-y divide-black/5 rounded-[var(--sf-radius)] bg-white text-black">
          {lines.map(l => (
            <li key={l.item.productId} className="flex gap-4 p-4">
              <span className="h-20 w-20 shrink-0 overflow-hidden rounded-[var(--sf-radius)]">{l.product && <ProductImage img={l.product.img} name={nameOf(l.product, bn)} sizes="80px" />}</span>
              <div className="min-w-0 flex-1">
                {l.product ? <A to={`p/${l.product.slug}`} className="font-semibold hover:underline">{nameOf(l.product, bn)}</A> : <span className="font-semibold">{tr("Removed item", "সরানো পণ্য")}</span>}
                {l.product?.attributes && <div className="text-[0.82em] text-neutral-600">{Object.values(l.product.attributes).join(" / ")}</div>}
                {l.product && <div className="text-[0.9em]">{money(l.unitPrice)}{l.issue === "price_changed" && <span className="ml-2 text-neutral-600 line-through">{money(l.item.price)}</span>}</div>}
                <IssueNote issue={l.issue} max={l.max} />
                <div className="mt-2 flex items-center gap-3">{l.max > 0 && <QtyStepper value={Math.max(1, l.qty)} max={l.max} onChange={n => setQty(l.item.productId, n)} />}<button className="text-[0.82em] text-neutral-600 underline" onClick={() => setQty(l.item.productId, 0)}>{tr("Remove", "সরান")}</button></div>
              </div>
              <div className="text-right font-semibold">{l.product ? money(l.unitPrice * l.qty) : ""}</div>
            </li>
          ))}
        </ul>
        <div className="h-fit space-y-3 rounded-[var(--sf-radius)] bg-white p-5 text-black">
          <div className="flex justify-between font-semibold"><span>{tr("Subtotal", "সাবটোটাল")}</span><span>{money(subtotal)}</span></div>
          <p className="text-[0.8em] text-neutral-600">{tr("Delivery and discounts are worked out at checkout.", "ডেলিভারি ও ছাড় চেকআউটে হিসাব হবে।")}</p>
          <button className={`${btn} w-full`} disabled={lines.some(l => l.issue === "unavailable")} onClick={() => go("checkout")}>{tr("Checkout", "চেকআউট")}</button>
          <A to="products" className="block text-center text-[0.85em] underline">{tr("Continue shopping", "আরও কিনুন")}</A>
        </div>
      </div>
    </Shell>
  );
}
