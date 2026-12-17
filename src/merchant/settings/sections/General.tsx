// Settings: language and formats, integrations, data and backup, developer tools (docs/phase-G §3).
import { useState } from "react";
import { mockStore, useMockDb } from "../../../data/mock/store";
import { errorText, useShopRun } from "../../../data/shop/actions";
import { exportCsv, requestClosureTx, saveSettingsTx } from "../../../data/shop/config";
import { nextEvents } from "../../../data/shop/couriers";
import { courierEventTx, paymentResultTx } from "../../../data/shop/orders";
import { shopConnected } from "../../../data/shop/connected";
import { shopStore, useShop } from "../../../data/shop/store";
import { useWebsite } from "../../../data/shop/useWebsite";
import type { ShopSettings } from "../../../data/shop/types";
import { useEntitlement } from "../../../entitlements";
import { useLocale } from "../../../i18n";
import { BASE_PATH } from "../../../router/legacyRoute";
import Button from "../../../ui/Button";
import { StatusBadge } from "../../../ui/Display";
import { Select, StickySaveBar, TextInput, Toggle } from "../../../ui/Form";
import Icon from "../../../ui/Icon";
import { Dialog } from "../../../ui/Sheet";
import { useConfirm } from "../../../ui/Confirm";
import { useToast } from "../../../ui/Toast";
import { useCan } from "../../access";
import { Card, PlanNote, Textarea, useMerchantNav } from "../../kit";
import { useSectionForm } from "..";

// ── language and formats ─────────────────────────────────────────────────────────
export function LanguageSection() {
  const { tr, setSettings, date } = useLocale();
  const f = useSectionForm<ShopSettings["language"]>("language", s => s.language);
  const { value: v, setValue: setV } = f;
  const save = async () => {
    const ok = await f.save((d, x, base, c) => saveSettingsTx(d, "language", { language: x, rounding: x.rounding !== "none", roundingStep: x.rounding === "5" ? 5 : 1 }, base, c), undefined, x => ({ language: x }));
    // the shop default also applies to this device right away (each person can still switch from the top bar)
    if (ok) setSettings({ lang: v.uiLang, uiDigits: v.uiDigits, receiptDigits: v.receiptDigits, calendar: v.bnCalendar ? "bangla" : "gregorian" });
  };
  const sample = new Date(2026, 11, 16);
  const fmt = v.dateFormat === "dmy" ? "16/12/2026" : v.dateFormat === "ymd" ? "2026-12-16" : date(sample.toISOString());
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Language", "ভাষা")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={tr("Default app language", "অ্যাপের মূল ভাষা")} value={v.uiLang} onChange={x => setV({ ...v, uiLang: x as "en" | "bn" })} options={[{ value: "en", label: "English" }, { value: "bn", label: "বাংলা" }]} />
          <Select label={tr("Digits in the app", "অ্যাপে অঙ্ক")} value={v.uiDigits} onChange={x => setV({ ...v, uiDigits: x as "en" | "bn" })} options={[{ value: "bn", label: "১২৩" }, { value: "en", label: "123" }]} />
          <Select label={tr("Digits on receipts", "রসিদে অঙ্ক")} value={v.receiptDigits} onChange={x => setV({ ...v, receiptDigits: x as "en" | "bn" })} options={[{ value: "en", label: "123" }, { value: "bn", label: "১২৩" }]} />
          <Select label={tr("Date format", "তারিখের ফরম্যাট")} value={v.dateFormat} onChange={x => setV({ ...v, dateFormat: x as ShopSettings["language"]["dateFormat"] })} options={[{ value: "d_mon_y", label: "16 Dec 2026" }, { value: "dmy", label: "16/12/2026" }, { value: "ymd", label: "2026-12-16" }]} hint={tr(`Example: ${fmt}`, `উদাহরণ: ${fmt}`)} />
        </div>
        <div className="mt-3"><Toggle checked={v.bnCalendar} onChange={x => setV({ ...v, bnCalendar: x })} label={tr("Show the Bangla calendar date too", "বাংলা ক্যালেন্ডারের তারিখও দেখাবে")} /></div>
        <p className="mt-2 text-[12px] text-neutral-500">{tr("Phone numbers, BIN and barcodes always use 0–9.", "ফোন নম্বর, BIN ও বারকোড সবসময় ০–৯ নয়, 0–9 দিয়ে লেখা হয়।")}</p>
      </Card>
      <Card title={tr("Cash rounding", "ক্যাশ রাউন্ডিং")}>
        <div role="radiogroup" aria-label={tr("Cash rounding", "ক্যাশ রাউন্ডিং")} className="flex flex-wrap gap-2">
          {([["none", tr("None", "নেই")], ["1", tr("To ৳1", "৳১ পর্যন্ত")], ["5", tr("To ৳5", "৳৫ পর্যন্ত")]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={v.rounding === k} onClick={() => setV({ ...v, rounding: k })} className={`h-11 rounded-xl border px-4 text-[13.5px] font-semibold ${v.rounding === k ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}>{l}</button>
          ))}
        </div>
      </Card>
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={save} onDiscard={f.discard} />
    </fieldset>
  );
}

// ── integrations ─────────────────────────────────────────────────────────────────
export function IntegrationsSection() {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  const couriers = useShop(d => d.courierAccounts.filter(a => a.status === "connected").length);
  const store = useWebsite();
  const cards: { icon: string; name: string; body: string; status: React.ReactNode; to?: string }[] = [
    { icon: "truck", name: tr("Couriers", "কুরিয়ার"), body: tr("Steadfast, Pathao, RedX and more: book parcels and track COD.", "স্টেডফাস্ট, পাঠাও, রেডএক্স: পার্সেল বুক ও COD ট্র্যাক।"), status: couriers ? <StatusBadge tone="success">{tr(`${couriers} connected`, `${couriers}টি যুক্ত`)}</StatusBadge> : <StatusBadge>{tr("Not connected", "যুক্ত নয়")}</StatusBadge>, to: "delivery/couriers" },
    { icon: "card", name: "SSLCommerz", body: tr("Online payments on your store: bKash, Nagad, cards.", "স্টোরে অনলাইন পেমেন্ট: বিকাশ, নগদ, কার্ড।"), status: store.gateway ? <StatusBadge tone={store.gateway === "live" ? "success" : "warning"}>{store.gateway === "live" ? "Live" : "Sandbox"}</StatusBadge> : <StatusBadge>{tr("Not set up", "সেটআপ হয়নি")}</StatusBadge>, to: shopConnected ? "online-store/settings" : "settings/payments" },
    { icon: "activity", name: "Facebook Pixel", body: tr("Measure ads that bring orders.", "যে বিজ্ঞাপনে অর্ডার আসে তা মাপুন।"), status: store.pixelId ? <StatusBadge tone="success">{store.pixelId}</StatusBadge> : <StatusBadge>{tr("Not set up", "সেটআপ হয়নি")}</StatusBadge>, to: "online-store/settings" },
    { icon: "trendUp", name: "Google Analytics 4", body: tr("Visitors and sales on your store.", "স্টোরের ভিজিটর ও বিক্রি।"), status: store.ga4Id ? <StatusBadge tone="success">{store.ga4Id}</StatusBadge> : <StatusBadge>{tr("Not set up", "সেটআপ হয়নি")}</StatusBadge>, to: "online-store/settings" },
    ...(shopConnected ? [
      { icon: "globe", name: tr("Google and Facebook product feeds", "গুগল ও ফেসবুক পণ্য ফিড"), body: tr("Show your products on Google Shopping and in your Facebook catalogue.", "গুগল শপিং ও ফেসবুক ক্যাটালগে পণ্য দেখান।"), status: store.live ? <StatusBadge tone="success">{tr("Ready", "তৈরি")}</StatusBadge> : <StatusBadge>{tr("Publish your website first", "আগে ওয়েবসাইট প্রকাশ করুন")}</StatusBadge>, to: "online-store/marketing" },
      { icon: "send", name: "WhatsApp Business", body: tr("Send receipts and reminders from your own number.", "নিজের নম্বর থেকে রসিদ ও রিমাইন্ডার পাঠান।"), status: null, to: "settings/whatsapp" },
    ] : []),
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map(c => (
        <div key={c.name} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4">
          <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100"><Icon name={c.icon} size={17} /></span><b className="text-[14.5px]">{c.name}</b></div>
          <p className="mt-2 flex-1 text-[13px] text-neutral-600">{c.body}</p>
          <div className="mt-3 flex items-center justify-between gap-2">{c.status}{c.to && <Button size="sm" variant="secondary" onClick={() => go(c.to!)}>{tr("Set up", "সেটআপ")}</Button>}</div>
        </div>
      ))}
    </div>
  );
}

// ── data and backup ──────────────────────────────────────────────────────────────
export function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function DataSection() {
  const { tr, date } = useLocale();
  const { tenant } = useEntitlement();
  const { go } = useMerchantNav();
  const can = useCan();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const db = useShop(d => d);
  const f = useSectionForm<ShopSettings["data"]>("data", s => s.data);
  const { value: v, setValue: setV } = f;
  const [closing, setClosing] = useState<string | null>(null);
  const exportable = can("export.data");
  const exp = (kind: "products" | "customers" | "sales" | "khata") => { download(`${tenant.slug}-${kind}-${new Date().toISOString().slice(0, 10)}.csv`, exportCsv(db, kind)); toast(tr("Downloaded", "ডাউনলোড হয়েছে")); };
  const emailErr = v.backupEvery !== "off" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.backupEmail) ? tr("Enter the email to send backups to", "ব্যাকআপ পাঠানোর ইমেইল দিন") : undefined;
  const KINDS: ["products" | "customers" | "sales" | "khata", string, string][] = [["products", "Products", "পণ্য"], ["customers", "Customers", "গ্রাহক"], ["sales", "Sales", "বিক্রি"], ["khata", "Khata", "খাতা"]];
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Export", "এক্সপোর্ট")} subtitle={tr("CSV files that open in Excel and Google Sheets. Bangla is kept.", "Excel ও Google Sheets-এ খোলে এমন CSV। বাংলা ঠিক থাকে।")}>
        {!exportable ? <PlanNote>{tr("Your role can't export data", "আপনার রোলে ডেটা এক্সপোর্ট নেই")}</PlanNote> : (
          <div className="grid gap-2 sm:grid-cols-4">{KINDS.map(([k, en, bn]) => <Button key={k} variant="secondary" icon="arrowDown" disabled={false} onClick={() => exp(k)}>{tr(en, bn)}</Button>)}</div>
        )}
        <div className="mt-3"><Button variant="ghost" icon="arrowUp" onClick={() => go("products/import")}>{tr("Import products from a file", "ফাইল থেকে পণ্য ইমপোর্ট")}</Button></div>
      </Card>
      <Card title={tr("Scheduled backup", "নির্ধারিত ব্যাকআপ")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={tr("Email a backup", "ব্যাকআপ ইমেইল")} value={v.backupEvery} onChange={x => setV({ ...v, backupEvery: x as typeof v.backupEvery })} options={[{ value: "off", label: tr("Off", "বন্ধ") }, { value: "weekly", label: tr("Every week", "প্রতি সপ্তাহে") }, { value: "monthly", label: tr("Every month", "প্রতি মাসে") }]} />
          <TextInput label={tr("Send to", "যেখানে যাবে")} type="email" value={v.backupEmail} onChange={e => setV({ ...v, backupEmail: e.target.value.trim() })} error={emailErr} />
        </div>
        <p className="mt-2 text-[12px] text-neutral-500">{tr("Demo: backups are emailed once the live service starts.", "ডেমো: লাইভ সার্ভিস চালু হলে ব্যাকআপ ইমেইলে যাবে।")}</p>
      </Card>
      <Card title={tr("Danger zone", "ঝুঁকির অংশ")}>
        {db.settings.data.closureRequestedAt ? (
          <p className="text-[13.5px]">{tr(`Closure requested on ${date(db.settings.data.closureRequestedAt)}. Our team will contact you. Your data stays readable for 90 days.`, `${date(db.settings.data.closureRequestedAt)} তারিখে বন্ধের আবেদন হয়েছে। আমাদের টিম যোগাযোগ করবে। ৯০ দিন ডেটা দেখা যাবে।`)}</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-md text-[13px] text-neutral-600">{tr("Close the shop for good. You get a full export first, and can read your data for 90 days.", "দোকান স্থায়ীভাবে বন্ধ। আগে পুরো এক্সপোর্ট পাবেন, ৯০ দিন ডেটা দেখা যাবে।")}</p>
            <Button variant="danger" disabled={!can("billing.manage")} onClick={() => setClosing("")}>{tr("Close shop", "দোকান বন্ধ")}</Button>
          </div>
        )}
      </Card>
      {closing !== null && (
        <Dialog open onClose={() => setClosing(null)} title={tr("Close this shop?", "দোকান বন্ধ করবেন?")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setClosing(null)}>{tr("Keep the shop", "দোকান রাখুন")}</Button><Button variant="danger" onClick={async () => {
            if (!(await confirm({ title: tr("Send the closure request?", "বন্ধের আবেদন পাঠাবেন?"), body: tr("We download your products, customers, sales and khata now.", "এখনই পণ্য, গ্রাহক, বিক্রি ও খাতা ডাউনলোড হবে।"), confirmLabel: tr("Request closure", "বন্ধের আবেদন"), tone: "danger" }))) return;
            try { run((d, c) => requestClosureTx(d, closing, c)); KINDS.forEach(([k]) => exp(k)); setClosing(null); } catch (e) { toast(errorText(e), "error"); }
          }}>{tr("Continue", "এগিয়ে যান")}</Button></>}>
          <Textarea label={tr("Why are you closing? (helps us improve)", "কেন বন্ধ করছেন? (আমাদের উন্নতিতে সাহায্য করে)")} value={closing} onChange={setClosing} />
        </Dialog>
      )}
      <StickySaveBar dirty={f.dirty} onSave={() => { if (!emailErr) f.save((d, x, base, c) => saveSettingsTx(d, "data", { data: { ...d.settings.data, backupEmail: x.backupEmail, backupEvery: x.backupEvery } }, base, c)); }} onDiscard={f.discard} />
    </fieldset>
  );
}

// ── developer (mock build only) ──────────────────────────────────────────────────
export function DeveloperSection() {
  const { tr } = useLocale();
  const { tenant } = useEntitlement();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const mock = useMockDb(d => d.settings);
  const tenants = useMockDb(d => d.tenants.filter(t => t.demo === "full"));
  const offline = useShop(d => d.settings.developer.offline);
  const act = (fn: () => string) => { try { toast(fn()); } catch (e) { toast(errorText(e), "error"); } };
  return (
    <div className="space-y-4">
      <p className="rounded-2xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-[13px] text-neutral-800">{tr("Only in the demo build. Phase H removes this page.", "শুধু ডেমো বিল্ডে। ফেজ H-এ এই পেজ থাকবে না।")}</p>
      <Card title={tr("Network", "নেটওয়ার্ক")}>
        <div className="divide-y divide-neutral-100">
          <Toggle checked={mock.latencyMs[0] >= 1000} onChange={x => mockStore.update(d => ({ ...d, settings: { ...d.settings, latencyMs: x ? [1000, 2000] : [150, 400] } }))} label={tr("Slow network (1–2 s)", "ধীর নেটওয়ার্ক (১–২ সেকেন্ড)")} description={tr("Lists show their loading state", "তালিকায় লোডিং দেখাবে")} />
          <Toggle checked={mock.errorRate > 0} onChange={x => mockStore.update(d => ({ ...d, settings: { ...d.settings, errorRate: x ? 0.3 : 0 } }))} label={tr("Random errors (30%)", "এলোমেলো এরর (৩০%)")} description={tr("Lists show their error state with Retry", "তালিকায় এরর ও আবার চেষ্টা দেখাবে")} />
          <Toggle checked={offline} onChange={x => run(d => ({ ...d, settings: { ...d.settings, developer: { offline: x } } }))} label={tr("Offline", "অফলাইন")} description={tr("Shows the offline banner", "অফলাইন ব্যানার দেখাবে")} />
        </div>
      </Card>
      <Card title={tr("Clock", "ঘড়ি")} subtitle={tr(`Offset: ${mock.clockOffsetDays} days. Moves trials, renewals and due dates.`, `পার্থক্য: ${mock.clockOffsetDays} দিন। ট্রায়াল, নবায়ন ও বাকির তারিখ সরে যায়।`)}>
        <div className="flex flex-wrap gap-2">
          {[-1, 1, 7, 30].map(n => <Button key={n} variant="secondary" onClick={() => mockStore.update(d => ({ ...d, settings: { ...d.settings, clockOffsetDays: d.settings.clockOffsetDays + n } }))}>{n > 0 ? `+${n}` : n} {tr("days", "দিন")}</Button>)}
          <Button variant="ghost" onClick={() => mockStore.update(d => ({ ...d, settings: { ...d.settings, clockOffsetDays: 0 } }))}>{tr("Reset clock", "ঘড়ি রিসেট")}</Button>
        </div>
      </Card>
      <Card title={tr("Simulate webhooks", "ওয়েবহুক সিমুলেট")}>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon="truck" onClick={() => act(() => {
            const n = run((d, c) => { let x = d, moved = 0; for (const o of d.orders.filter(y => y.status === "shipped" && y.shipment)) { const nx = nextEvents(o.shipment!.status).find(s => s !== "cancelled" && s !== "failed_attempt"); if (nx) { x = courierEventTx(x, o.id, nx, c); moved++; } } return { db: x, moved }; }).moved;
            return tr(`Courier: ${n} parcels moved one step`, `কুরিয়ার: ${n}টি পার্সেল এগিয়েছে`);
          })}>{tr("Courier status update", "কুরিয়ার আপডেট")}</Button>
          <Button variant="secondary" icon="card" onClick={() => act(() => {
            const n = run((d, c) => { let x = d, paid = 0; for (const o of d.orders.filter(y => y.status === "pending_payment")) { x = paymentResultTx(x, o.id, { ok: true, trxId: `SSL${Date.now().toString(36).toUpperCase()}` }, c); paid++; } return { db: x, paid }; }).paid;
            return tr(`Gateway: ${n} payments confirmed`, `গেটওয়ে: ${n}টি পেমেন্ট নিশ্চিত`);
          })}>{tr("Gateway payment success", "গেটওয়ে পেমেন্ট সফল")}</Button>
        </div>
      </Card>
      <Card title={tr("Demo shops and data", "ডেমো দোকান ও ডেটা")}>
        <div className="flex flex-wrap gap-2">
          {tenants.filter(t => t.slug !== tenant.slug).map(t => <Button key={t.id} variant="secondary" icon="store" onClick={() => window.location.assign(`${BASE_PATH}/${t.slug}/admin/dashboard`)}>{t.name}</Button>)}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" icon="rotateCcw" onClick={async () => { if (await confirm({ title: tr("Reset this shop's data?", "এই দোকানের ডেটা রিসেট করবেন?"), body: tr("Sales, stock and settings go back to the demo start.", "বিক্রি, স্টক ও সেটিংস ডেমোর শুরুতে ফিরবে।"), confirmLabel: tr("Reset shop", "দোকান রিসেট"), tone: "danger" })) { shopStore.reset(tenant); toast(tr("Shop data reset", "দোকানের ডেটা রিসেট")); } }}>{tr("Reset this shop", "এই দোকান রিসেট")}</Button>
          <Button variant="secondary" icon="rotateCcw" onClick={async () => { if (await confirm({ title: tr("Reset all demo data?", "সব ডেমো ডেটা রিসেট করবেন?"), body: tr("Every shop and the platform go back to the start.", "সব দোকান ও প্ল্যাটফর্ম শুরুতে ফিরবে।"), confirmLabel: tr("Reset everything", "সব রিসেট"), tone: "danger" })) { mockStore.reset(); toast(tr("Demo data reset", "ডেমো ডেটা রিসেট")); } }}>{tr("Reset all demo data", "সব ডেমো ডেটা রিসেট")}</Button>
        </div>
      </Card>
    </div>
  );
}
