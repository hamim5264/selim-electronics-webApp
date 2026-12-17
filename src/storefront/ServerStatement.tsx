// The public khata statement of a connected shop: what this customer owes, the entries and the numbers they can pay to.
// Reads GET /store/:slug/statements/:token. The shop writes the payment down when the money arrives.
import { useCallback, useEffect, useState } from "react";
import type { StatementView } from "@devengine/contracts/khata";
import { api, ApiError } from "../api/client";
import { errorText } from "../data/shop/actions";
import { useLocale } from "../i18n";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

const WHAT: Record<StatementView["entries"][number]["what"], [string, string]> = {
  sale: ["Purchase on credit", "বাকিতে কেনা"], return: ["Return", "ফেরত"], void: ["Sale cancelled", "বিক্রি বাতিল"], payment: ["Payment", "পরিশোধ"],
  credit: ["Taken on credit", "বাকিতে নেওয়া"], opening: ["Opening balance", "আগের বাকি"], correction: ["Correction", "সংশোধন"],
};
const WALLET: Record<string, [string, string]> = { bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ"], rocket: ["Rocket", "রকেট"], upay: ["Upay", "উপায়"] };
const KIND: Record<string, [string, string]> = { merchant: ["Merchant: use Payment", "মার্চেন্ট: পেমেন্ট করুন"], personal: ["Personal: use Send Money", "পার্সোনাল: সেন্ড মানি করুন"] };
type Gone = "unknown" | "revoked" | "expired";

export default function ServerStatement({ slug, token }: { slug: string; token: string }) {
  const { tr, bn, money, date, settings, setSettings } = useLocale();
  const [state, setState] = useState<{ view?: StatementView; gone?: Gone; error?: string }>({});
  const [copied, setCopied] = useState("");
  const load = useCallback(() => {
    setState({});
    return api<StatementView>("GET", `/store/${encodeURIComponent(slug)}/statements/${encodeURIComponent(token)}`).then(view => ({ view }), (e: unknown) =>
      e instanceof ApiError && e.status === 404 ? { gone: (e.details as { reason?: Gone } | undefined)?.reason ?? ("unknown" as Gone) } : { error: errorText(e) });
  }, [slug, token]);
  useEffect(() => {
    let live = true;
    void load().then(s => { if (live) setState(s); });
    return () => { live = false; };
  }, [load]);
  useEffect(() => {
    // a private page: search engines and other sites must not learn its address
    const tags = [["robots", "noindex"], ["referrer", "no-referrer"]].map(([name, content]) => Object.assign(document.createElement("meta"), { name, content }));
    document.head.append(...tags);
    return () => tags.forEach(m => m.remove());
  }, []);

  const { view: v, gone, error } = state;
  const pick = (x: [string, string] | undefined, or: string) => (x ? (bn ? x[1] : x[0]) : or);
  const shopName = v ? (bn && v.shop.nameBn ? v.shop.nameBn : v.shop.nameEn) : "";
  return (
    <div className="min-h-dvh bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            {v?.shop.logo && <img src={v.shop.logo} alt="" className="h-10 w-10 shrink-0 rounded-xl object-contain" />}
            <div className="min-w-0">
              <div className="truncate text-[16px] font-bold">{shopName || tr("Khata statement", "খাতার হিসাব")}</div>
              {v && <div className="truncate text-[12px] text-neutral-500">{[v.shop.address, v.shop.phone].filter(Boolean).join(" · ")}</div>}
            </div>
          </div>
          <button type="button" onClick={() => setSettings({ lang: settings.lang === "bn" ? "en" : "bn" })} className="shrink-0 rounded-lg border border-neutral-200 px-2.5 py-1 text-[12px] font-semibold">{settings.lang === "bn" ? "English" : "বাংলা"}</button>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {v ? <>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="text-[13px] text-neutral-500">{tr("Statement for", "স্টেটমেন্ট")}</div>
            <h1 className="text-[19px] font-bold">{bn && v.customer.nameBn ? v.customer.nameBn : v.customer.nameEn}</h1>
            <div className="mt-4 text-[12.5px] font-medium text-neutral-500">{v.due > 0 ? tr("You owe", "আপনার বাকি") : v.due < 0 ? tr("Your advance with the shop", "দোকানে আপনার অগ্রিম") : tr("All settled", "সব পরিশোধিত")}</div>
            <div className={`text-[32px] font-bold tabular-nums ${v.due > 0 ? "text-red-600" : "text-cyan-700"}`}>{money(Math.abs(v.due))}</div>
            <div className="mt-3 text-[11.5px] text-neutral-500">{tr(`Link valid until ${date(v.expiresAt)}`, `লিংকের মেয়াদ ${date(v.expiresAt)} পর্যন্ত`)}</div>
          </section>
          {v.due > 0 && v.wallets.length > 0 && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="text-[14px] font-bold">{tr("How to pay", "যেভাবে পরিশোধ করবেন")}</h2>
              <ul className="mt-3 divide-y divide-neutral-100">
                {v.wallets.map(w => (
                  <li key={w.method + w.number} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">{pick(WALLET[w.method], w.method)} · <span className="font-mono">{w.number}</span></span><span className="block text-[12px] text-neutral-500">{pick(KIND[w.type], w.type)}</span></span>
                    <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(w.number).then(() => setCopied(w.number), () => undefined); }}>{copied === w.number ? tr("Copied", "কপি হয়েছে") : tr("Copy", "কপি")}</Button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12.5px] text-neutral-600">{tr(`After you pay, send the TrxID to the shop${v.shop.phone ? ` (${v.shop.phone})` : ""}. Your balance changes when they write it down.`, `পরিশোধের পর TrxID দোকানে জানান${v.shop.phone ? ` (${v.shop.phone})` : ""}। তারা লিখলে আপনার বাকি কমবে।`)}</p>
            </section>
          )}
          <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            <h2 className="border-b border-neutral-100 px-4 py-3 text-[14px] font-bold">{tr("Recent entries", "সাম্প্রতিক এন্ট্রি")}</h2>
            <ul className="divide-y divide-neutral-100">
              {v.entries.map((e, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">{pick(WHAT[e.what], "")}{e.ref ? ` · ${e.ref}` : ""}</span>
                    <span className="block text-[11.5px] text-neutral-500">{date(e.at)} · {tr("balance", "ব্যালেন্স")} {money(e.balance)}</span>
                  </span>
                  <span className={`text-[14px] font-bold tabular-nums ${e.kind === "gave" ? "text-red-600" : "text-cyan-700"}`}>{e.kind === "gave" ? "+" : "−"}{money(e.amount)}</span>
                </li>
              ))}
              {!v.entries.length && <li className="px-4 py-5 text-center text-[13px] text-neutral-500">{tr("No entries in this period", "এই সময়ে কোনো এন্ট্রি নেই")}</li>}
              {v.before !== 0 && <li className="flex justify-between px-4 py-2.5 text-[13px] text-neutral-600"><span>{tr("Balance before these", "এর আগের ব্যালেন্স")}</span><span className="tabular-nums">{money(v.before)}</span></li>}
            </ul>
            <div className="border-t border-neutral-100 px-4 py-2 text-[11.5px] text-neutral-500">{tr("+ you took on credit · − you paid", "+ বাকিতে নিয়েছেন · − পরিশোধ করেছেন")}</div>
          </section>
        </> : gone ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-neutral-100"><Icon name="lock" size={20} /></span>
            <h1 className="text-[17px] font-bold">{gone === "expired" ? tr("This link has expired", "এই লিংকের মেয়াদ শেষ") : gone === "revoked" ? tr("This link was turned off", "এই লিংক বন্ধ করা হয়েছে") : tr("Statement not found", "স্টেটমেন্ট পাওয়া যায়নি")}</h1>
            <p className="mt-1.5 text-[13.5px] text-neutral-500">{tr("Ask the shop for a new link.", "দোকানের কাছে নতুন লিংক চান।")}</p>
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
            <p className="text-[13.5px] text-neutral-700">{error}</p>
            <Button className="mt-4" onClick={() => void load().then(setState)}>{tr("Try again", "আবার চেষ্টা")}</Button>
          </div>
        ) : <div className="flex justify-center py-16"><span className="h-8 w-8 animate-spin rounded-full border-2 border-black border-t-transparent" role="status" aria-label={tr("Loading", "লোড হচ্ছে")} /></div>}
        <p className="text-center text-[11.5px] text-neutral-400">{tr("Powered by DevEngine POS · this page is private to you", "DevEngine POS · এই পেজটি শুধু আপনার জন্য")}</p>
      </main>
    </div>
  );
}
