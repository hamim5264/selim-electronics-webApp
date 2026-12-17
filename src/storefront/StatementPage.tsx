// Public khata statement (docs/phase-D §2.5): /:shop/s/:token. No sign-in. Shows one customer's balance and entries
// for the link's lifetime, and a mock bKash/Nagad/card "Pay now" that writes a `got` entry when it succeeds.
// It never shows internal notes, photos or other customers.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { mockNow, mockStore } from "../data/mock/store";
import { errorText, runShop } from "../data/shop/actions";
import { countLinkViewTx, khataLedger, payByLinkTx, readShareLink } from "../data/shop/ledger";
import { shopStore } from "../data/shop/store";
import type { KhataEntry, ShopDb } from "../data/shop/types";
import { useLocale } from "../i18n";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { shopConnected } from "../data/shop/connected";
import ServerStatement from "./ServerStatement";

const REF: Record<KhataEntry["refType"], [string, string]> = {
  sale: ["Purchase on credit", "বাকিতে কেনা"], return: ["Return", "ফেরত"], void: ["Sale cancelled", "বিক্রি বাতিল"],
  collection: ["Payment", "পরিশোধ"], manual: ["Entry", "এন্ট্রি"], payment_link: ["Paid online", "অনলাইনে পরিশোধ"], opening: ["Opening balance", "আগের বাকি"],
};
type Method = "bkash" | "nagad" | "card";

export default function StatementPage(p: { slug: string; token: string }) {
  return shopConnected ? <ServerStatement {...p} /> : <DemoStatement {...p} />;
}

function DemoStatement({ slug, token }: { slug: string; token: string }) {
  const { tr, bn, money, date, settings, setSettings } = useLocale();
  const tenant = useMemo(() => mockStore.tenantBySlug(slug), [slug]);
  const db = useSyncExternalStore(l => shopStore.subscribe(tenant, l), () => shopStore.get(tenant), () => shopStore.get(tenant));
  const counted = useRef(false);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState<{ amount: number; trx: string } | null>(null);

  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    if (readShareLink(shopStore.get(tenant), token, mockNow()).status === "ok") runShop(tenant, "customer", d => countLinkViewTx(d, token));
  }, [tenant, token]);

  const st = readShareLink(db, token, mockNow());
  const s = db.settings;
  const shopName = bn ? s.nameBn || s.nameEn : s.nameEn;
  const langToggle = (
    <button type="button" onClick={() => setSettings({ lang: settings.lang === "bn" ? "en" : "bn" })} className="rounded-lg border border-neutral-200 px-2.5 py-1 text-[12px] font-semibold">
      {settings.lang === "bn" ? "English" : "বাংলা"}
    </button>
  );

  return (
    <div className="min-h-dvh bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-[16px] font-bold">{shopName}</div>
            <div className="truncate text-[12px] text-neutral-500">{[s.address.area, s.address.district].filter(Boolean).join(", ")}{s.phone ? ` · ${s.phone}` : ""}</div>
          </div>
          {langToggle}
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {st.status !== "ok" ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-neutral-100"><Icon name="lock" size={20} /></span>
            <h1 className="text-[17px] font-bold">{st.status === "expired" ? tr("This link has expired", "এই লিংকের মেয়াদ শেষ") : st.status === "revoked" ? tr("This link was turned off", "এই লিংক বন্ধ করা হয়েছে") : tr("Statement not found", "স্টেটমেন্ট পাওয়া যায়নি")}</h1>
            <p className="mt-1.5 text-[13.5px] text-neutral-500">{tr(`Ask ${s.nameEn} for a new link.`, `${shopName}-এর কাছে নতুন লিংক চান।`)}</p>
          </div>
        ) : (
          renderStatement(db, st.customer.id, st.link.expiresAt, () => setPaying(true), paid)
        )}
        <p className="text-center text-[11.5px] text-neutral-400">{tr("Powered by DevEngine POS · this page is private to you", "DevEngine POS · এই পেজটি শুধু আপনার জন্য")}</p>
      </main>
      {paying && st.status === "ok" && (
        <PaySheet due={st.customer.due} onClose={() => setPaying(false)}
          onPay={(amount, method) => {
            const trx = `${method === "card" ? "CRD" : method.toUpperCase().slice(0, 3)}${Date.now().toString(36).toUpperCase()}`;
            runShop(tenant, "customer", (d, ctx) => payByLinkTx(d, token, { amount, method, trxId: trx }, ctx));
            setPaid({ amount, trx });
            setPaying(false);
          }} />
      )}
    </div>
  );

  // a render helper (not a component) so it shares the page's locale and settings without remounting
  function renderStatement(db: ShopDb, customerId: string, expiresAt: string, onPay: () => void, paid: { amount: number; trx: string } | null) {
    const c = db.customers.find(x => x.id === customerId)!;
    const since = mockNow().getTime() - Math.max(30, s.khata.statementDays) * 86400000;
    const all = khataLedger(db, customerId);
    const rows = all.filter(r => new Date(r.entry.at).getTime() >= since).reverse();
    const invoice = (e: KhataEntry) => (e.refType === "sale" || e.refType === "void" ? db.sales.find(x => x.id === e.refId)?.invoiceNo : null);
    return (
      <>
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <div className="text-[13px] text-neutral-500">{tr("Statement for", "স্টেটমেন্ট")}</div>
          <h1 className="text-[19px] font-bold">{bn ? c.nameBn || c.nameEn : c.nameEn}</h1>
          <div className="mt-4 text-[12.5px] font-medium text-neutral-500">{c.due > 0 ? tr("You owe", "আপনার বাকি") : c.due < 0 ? tr("Your advance with the shop", "দোকানে আপনার অগ্রিম") : tr("All settled", "সব পরিশোধিত")}</div>
          <div className={`text-[32px] font-bold tabular-nums ${c.due > 0 ? "text-red-600" : "text-cyan-700"}`}>{money(Math.abs(c.due))}</div>
          {paid && <div className="mt-3 rounded-xl bg-cyan-50 px-3 py-2 text-[13px] font-semibold text-cyan-800">{tr(`Thank you: ${money(paid.amount)} received (ref ${paid.trx}).`, `ধন্যবাদ: ${money(paid.amount)} পাওয়া গেছে (রেফ ${paid.trx})।`)}</div>}
          {c.due > 0 && <Button block size="lg" className="mt-4" onClick={onPay}>{tr("Pay now", "এখন পরিশোধ করুন")}</Button>}
          <div className="mt-3 text-[11.5px] text-neutral-500">{tr(`Link valid until ${date(expiresAt)}`, `লিংকের মেয়াদ ${date(expiresAt)} পর্যন্ত`)}</div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          <h2 className="border-b border-neutral-100 px-4 py-3 text-[14px] font-bold">{tr("Recent entries", "সাম্প্রতিক এন্ট্রি")}</h2>
          <ul className="divide-y divide-neutral-100">
            {rows.map(({ entry: e, balance }) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium">{e.reverses ? tr("Correction", "সংশোধন") : bn ? REF[e.refType][1] : REF[e.refType][0]}{invoice(e) ? ` · ${invoice(e)}` : ""}</span>
                  <span className="block text-[11.5px] text-neutral-500">{date(e.at)} · {tr("balance", "ব্যালেন্স")} {money(balance)}</span>
                </span>
                <span className={`text-[14px] font-bold tabular-nums ${e.kind === "gave" ? "text-red-600" : "text-cyan-700"}`}>{e.kind === "gave" ? "+" : "−"}{money(e.amount)}</span>
              </li>
            ))}
            {!rows.length && <li className="px-4 py-5 text-center text-[13px] text-neutral-500">{tr("No entries in this period", "এই সময়ে কোনো এন্ট্রি নেই")}</li>}
          </ul>
          <div className="border-t border-neutral-100 px-4 py-2 text-[11.5px] text-neutral-500">{tr("+ you took on credit · − you paid", "+ বাকিতে নিয়েছেন · − পরিশোধ করেছেন")}</div>
        </section>
      </>
    );
  }
}

function PaySheet({ due, onClose, onPay }: { due: number; onClose: () => void; onPay: (amount: number, method: Method) => void }) {
  const { tr, money } = useLocale();
  const [method, setMethod] = useState<Method>("bkash");
  const [text, setText] = useState(String(due / 100));
  const [step, setStep] = useState<"form" | "wait">("form");
  const [err, setErr] = useState("");
  const amount = Math.round((Number(text.replace(/[^0-9.]/g, "")) || 0) * 100);
  const go = () => {
    if (!(amount > 0) || amount > due) return setErr(tr("Enter an amount up to what you owe", "বাকির সমান বা কম টাকা লিখুন"));
    setErr(""); setStep("wait");
    window.setTimeout(() => { try { onPay(amount, method); } catch (e) { setErr(errorText(e)); setStep("form"); } }, 900);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={tr("Pay", "পরিশোধ")} className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={e => e.stopPropagation()}>
        {step === "wait" ? (
          <div className="py-8 text-center">
            <span className="mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-black border-t-transparent" />
            <div className="text-[14px] font-semibold">{tr("Confirming the payment…", "পেমেন্ট নিশ্চিত করা হচ্ছে…")}</div>
            <div className="mt-1 text-[12px] text-neutral-500">{tr("Demo gateway: no real money moves.", "ডেমো: আসল টাকা যায় না।")}</div>
          </div>
        ) : (
          <div className="space-y-4">
            <h2 className="text-[17px] font-bold">{tr("Pay the shop", "দোকানে পরিশোধ")}</h2>
            <div className="grid grid-cols-3 gap-2">
              {(["bkash", "nagad", "card"] as Method[]).map(m => (
                <button key={m} type="button" onClick={() => setMethod(m)} className={`h-11 rounded-xl border text-[13px] font-semibold ${method === m ? "border-black bg-black text-white" : "border-neutral-200"}`}>
                  {m === "bkash" ? tr("bKash", "বিকাশ") : m === "nagad" ? tr("Nagad", "নগদ") : tr("Card", "কার্ড")}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-semibold">{tr(`Amount (due ${money(due)})`, `টাকা (বাকি ${money(due)})`)}</span>
              <span className="flex h-12 items-center rounded-xl border border-neutral-200 px-3 focus-within:border-black">
                <span className="text-[15px] font-semibold text-neutral-500">৳</span>
                <input inputMode="decimal" value={text} onChange={e => setText(e.target.value)} className="ml-1 w-full bg-transparent text-[17px] font-bold outline-none" aria-label={tr("Amount", "টাকা")} />
              </span>
            </label>
            {err && <p className="text-[12.5px] font-medium text-red-600">{err}</p>}
            <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button block onClick={go}>{tr(`Pay ${money(amount)}`, `${money(amount)} পরিশোধ`)}</Button></div>
          </div>
        )}
      </div>
    </div>
  );
}
