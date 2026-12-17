// The link at the end of an offer SMS (/:shop/stop/:code): one press and this shop sends no more offers. No sign-in;
// the page shows the shop's name and nothing about the person.
import { useCallback, useEffect, useState } from "react";
import type { OfferStop } from "@devengine/contracts/campaigns";
import { ApiError, api } from "../api/client";
import { errorText } from "../data/shop/actions";
import { useLocale } from "../i18n";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

export default function StopOffersPage({ slug, code }: { slug: string; code: string }) {
  const { tr, bn, settings, setSettings } = useLocale();
  const [view, setView] = useState<OfferStop | null>(null);
  const [problem, setProblem] = useState<{ gone?: boolean; text?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const path = `/store/${encodeURIComponent(slug)}/offers/${encodeURIComponent(code)}`;
  const ask = useCallback(async (stop?: boolean) => {
    setBusy(true); setProblem(null);
    try { setView(await (stop === undefined ? api<OfferStop>("GET", path) : api<OfferStop>("POST", path, { stop }))); }
    catch (e) { setProblem(e instanceof ApiError && (e.status === 404 || e.status === 400) ? { gone: true } : { text: errorText(e) }); }
    setBusy(false);
  }, [path]);
  useEffect(() => { void ask(); }, [ask]);
  useEffect(() => {
    const tags = [["robots", "noindex"], ["referrer", "no-referrer"]].map(([name, content]) => Object.assign(document.createElement("meta"), { name, content }));
    document.head.append(...tags);
    return () => tags.forEach(m => m.remove());
  }, []);
  const shop = view ? (bn && view.shopBn) || view.shop : "";
  return (
    <div className="grid min-h-dvh place-items-center bg-neutral-50 p-4">
      <main className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center" aria-busy={busy}>
        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-neutral-100"><Icon name={view?.stopped ? "checkCircle" : "send"} size={20} /></span>
        {problem?.gone ? <>
          <h1 className="text-[18px] font-bold">{tr("This link doesn't work", "লিংকটি কাজ করছে না")}</h1>
          <p className="mt-2 text-[13.5px] text-neutral-600">{tr("Ask the shop to stop sending you offers.", "অফার বন্ধ করতে দোকানে বলুন।")}</p>
        </> : problem && !view ? <>
          <p role="alert" className="text-[14px] font-medium text-red-600">{problem.text}</p>
          <div className="mt-4"><Button variant="secondary" onClick={() => void ask()}>{tr("Try again", "আবার চেষ্টা")}</Button></div>
        </> : !view ? <p role="status" className="text-[14px] text-neutral-600">{tr("One moment…", "একটু অপেক্ষা…")}</p> : view.stopped ? <>
          <h1 className="text-[18px] font-bold">{tr(`No more offers from ${shop}`, `${shop} থেকে আর অফার আসবে না`)}</h1>
          <p className="mt-2 text-[13.5px] text-neutral-600">{tr("Messages about your own orders and payments still come.", "আপনার নিজের অর্ডার ও পেমেন্টের মেসেজ আসবে।")}</p>
          <div className="mt-5"><Button variant="ghost" loading={busy} onClick={() => void ask(false)}>{tr("I want offers after all", "আবার অফার পেতে চাই")}</Button></div>
        </> : <>
          <h1 className="text-[18px] font-bold">{tr(`Stop offers from ${shop}?`, `${shop}-এর অফার বন্ধ করবেন?`)}</h1>
          <p className="mt-2 text-[13.5px] text-neutral-600">{tr("You'll get no more offer SMS from this shop.", "এই দোকান থেকে আর অফারের এসএমএস পাবেন না।")}</p>
          <div className="mt-5"><Button loading={busy} onClick={() => void ask(true)}>{tr("Stop offers", "অফার বন্ধ করুন")}</Button></div>
        </>}
        {problem && view && <p role="alert" className="mt-3 text-[13px] font-medium text-red-600">{problem.text}</p>}
        <button type="button" className="mt-6 text-[12.5px] font-semibold text-neutral-500 underline" onClick={() => setSettings({ lang: settings.lang === "bn" ? "en" : "bn" })}>{settings.lang === "bn" ? "English" : "বাংলা"}</button>
      </main>
    </div>
  );
}
