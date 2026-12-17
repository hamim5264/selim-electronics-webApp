// Business settings (docs/phase-G §3): a grouped list on phone, list + detail from tablet up.
// Every section saves through a versioned transaction (a stale edit is refused, like a 409 in phase H).
import { useEffect, useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { sectionVersion } from "../../data/shop/config";
import { refreshAfter, shopConnected } from "../../data/shop/connected";
import { shopStore, useShop, useShopTenant } from "../../data/shop/store";
import { saveSection } from "../../data/shop/tillActions";
import { ApiError } from "../../api/client";
import type { SettingsSection } from "@devengine/contracts/shop-settings";
import type { ShopDb, ShopSettings } from "../../data/shop/types";
import type { Ctx } from "../../data/shop/base";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Page, useMerchantNav, useWritable } from "../kit";
import ConnectedBranches from "./sections/ConnectedBranches";
import ConnectedData from "./sections/ConnectedData";
import ApiSection from "./sections/Api";
import MenuSection from "./sections/Menu";
import SellingRulesSection from "./sections/SellingRules";
import { BranchesSection, BusinessSection, PaymentsSection, TaxSection } from "./sections/Shop";
import { BarcodeSection, LabelsSection, PrintersSection, ReceiptsSection } from "./sections/Selling";
import { NotificationsSection, SmsSection } from "./sections/Messages";
import OrderMessagesSection from "./sections/OrderMessages";
import WhatsappSection from "./sections/Whatsapp";
import { DataSection, DeveloperSection, IntegrationsSection, LanguageSection } from "./sections/General";

type SectionDef = { id: string; icon: string; en: string; bn: string; hint: [string, string]; render: () => React.ReactNode; dev?: boolean };
type Group = { en: string; bn: string; items: SectionDef[] };

/** Their backend step comes later, so a connected shop doesn't show them. */
const LATER = new Set(["developer"]);
/** Only with the server: they send real messages. */
const ONLINE = new Set(["order-messages", "whatsapp"]);
const EVERY_GROUP: Group[] = [
  { en: "Shop", bn: "দোকান", items: [
    { id: "business", icon: "store", en: "Business profile", bn: "ব্যবসার তথ্য", hint: ["Name, licence, owner, hours", "নাম, লাইসেন্স, মালিক, সময়"], render: () => <BusinessSection /> },
    { id: "branches", icon: "mapPin", en: "Branches and registers", bn: "শাখা ও কাউন্টার", hint: ["Shops, warehouses, tills", "দোকান, গুদাম, কাউন্টার"], render: () => (shopConnected ? <ConnectedBranches /> : <BranchesSection />) },
    { id: "tax", icon: "receipt", en: "Tax and VAT", bn: "কর ও ভ্যাট", hint: ["VAT status, BIN, rates", "ভ্যাট অবস্থা, BIN, হার"], render: () => <TaxSection /> },
    { id: "payments", icon: "wallet", en: "Payment methods", bn: "পেমেন্ট পদ্ধতি", hint: ["Cash, wallets, card, gateway", "ক্যাশ, ওয়ালেট, কার্ড, গেটওয়ে"], render: () => <PaymentsSection /> },
  ] },
  { en: "Selling", bn: "বিক্রি", items: [
    { id: "selling", icon: "pos", en: "Selling rules", bn: "বিক্রির নিয়ম", hint: ["Low stock, returns, cash count", "স্টক শেষ, ফেরত, ক্যাশ গণনা"], render: () => <SellingRulesSection /> },
    { id: "receipts", icon: "printer", en: "Receipts and invoices", bn: "রসিদ ও চালান", hint: ["Template, paper, footer", "টেমপ্লেট, কাগজ, ফুটার"], render: () => <ReceiptsSection /> },
    { id: "printers", icon: "printer", en: "Printers and hardware", bn: "প্রিন্টার ও হার্ডওয়্যার", hint: ["Connection, paper, drawer", "সংযোগ, কাগজ, ড্রয়ার"], render: () => <PrintersSection /> },
    { id: "labels", icon: "tag", en: "Labels", bn: "লেবেল", hint: ["Size, barcode, fields", "সাইজ, বারকোড, ঘর"], render: () => <LabelsSection /> },
    { id: "barcode", icon: "barcode", en: "Barcodes and scale", bn: "বারকোড ও ওজন মেশিন", hint: ["Internal codes, scale labels", "নিজস্ব কোড, ওজনের লেবেল"], render: () => <BarcodeSection /> },
  ] },
  { en: "Messages", bn: "বার্তা", items: [
    { id: "notifications", icon: "bell", en: "Notifications", bn: "নোটিফিকেশন", hint: ["Who hears about what", "কে কী জানবে"], render: () => <NotificationsSection /> },
    { id: "sms", icon: "send", en: "SMS", bn: "এসএমএস", hint: ["Sender, credits, templates", "প্রেরক, ক্রেডিট, টেমপ্লেট"], render: () => <SmsSection /> },
    { id: "order-messages", icon: "orders", en: "Order messages", bn: "অর্ডারের মেসেজ", hint: ["Received, sent, delivered", "পাওয়া, পাঠানো, ডেলিভারি"], render: () => <OrderMessagesSection /> },
    { id: "whatsapp", icon: "send", en: "WhatsApp Business", bn: "হোয়াটসঅ্যাপ বিজনেস", hint: ["Your own number at Meta", "মেটায় নিজের নম্বর"], render: () => <WhatsappSection /> },
  ] },
  { en: "General", bn: "সাধারণ", items: [
    { id: "language", icon: "globe", en: "Language and formats", bn: "ভাষা ও ফরম্যাট", hint: ["Bangla/English, digits, rounding", "বাংলা/ইংরেজি, অঙ্ক, রাউন্ডিং"], render: () => <LanguageSection /> },
    ...(shopConnected ? [{ id: "menu", icon: "menu", en: "Menu and Simple mode", bn: "মেনু ও সহজ মোড", hint: ["Hide the parts you don't use", "যা লাগে না লুকান"] as [string, string], render: () => <MenuSection /> }] : []),
    { id: "integrations", icon: "layers", en: "Integrations", bn: "ইন্টিগ্রেশন", hint: ["Couriers, gateway, Pixel, GA4", "কুরিয়ার, গেটওয়ে, পিক্সেল"], render: () => <IntegrationsSection /> },
    { id: "data", icon: "package", en: "Data and backup", bn: "ডেটা ও ব্যাকআপ", hint: ["Export, backup, close shop", "এক্সপোর্ট, ব্যাকআপ, দোকান বন্ধ"], render: () => (shopConnected ? <ConnectedData /> : <DataSection />) },
    ...(shopConnected ? [{ id: "api", icon: "layers", en: "API", bn: "API", hint: ["Keys and webhooks for other software", "অন্য সফটওয়্যারের জন্য কী ও ওয়েবহুক"] as [string, string], render: () => <ApiSection /> }] : []),
    { id: "developer", icon: "sliders", en: "Developer (demo)", bn: "ডেভেলপার (ডেমো)", hint: ["Mock data tools", "মক ডেটা টুল"], render: () => <DeveloperSection />, dev: true },
  ] },
];
export const SETTINGS_GROUPS = shopConnected ? EVERY_GROUP.map(g => ({ ...g, items: g.items.filter(s => !LATER.has(s.id)) })).filter(g => g.items.length) : EVERY_GROUP.map(g => ({ ...g, items: g.items.filter(s => !ONLINE.has(s.id)) }));
const ALL = SETTINGS_GROUPS.flatMap(g => g.items);

export default function SettingsModule({ sub }: { sub: string[] }) {
  const { tr, bn } = useLocale();
  const { go } = useMerchantNav();
  const can = useCan();
  const current = ALL.find(s => s.id === sub[0]);
  if (!can("settings.view")) return <NoAccess />;
  const list = (compact: boolean) => (
    <nav aria-label={tr("Settings sections", "সেটিংসের অংশ")} className="space-y-5">
      {SETTINGS_GROUPS.map(g => (
        <div key={g.en}>
          <h2 className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{bn ? g.bn : g.en}</h2>
          <ul className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            {g.items.map(s => {
              const on = current?.id === s.id;
              return (
                <li key={s.id} className="border-b border-neutral-100 last:border-0">
                  <button onClick={() => go(`settings/${s.id}`)} aria-current={on ? "page" : undefined}
                    className={`flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left ${on ? "bg-neutral-100" : "hover:bg-neutral-50"}`}>
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${on ? "bg-black text-brand" : "bg-neutral-100 text-neutral-700"}`}><Icon name={s.icon} size={16} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-black">{bn ? s.bn : s.en}</span>
                      {!compact && <span className="block truncate text-[12px] text-neutral-500">{bn ? s.hint[1] : s.hint[0]}</span>}
                    </span>
                    <Icon name="chevronRight" size={15} className="text-neutral-400" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
  return (
    <div className="flex min-h-0 flex-1">
      {/* tablet and up: list beside the section */}
      <aside className="hidden w-[300px] shrink-0 overflow-y-auto border-r border-neutral-200 bg-neutral-50 p-4 md:block lg:w-[320px]">
        <h1 className="mb-4 px-1 text-[20px] font-bold tracking-tight text-black">{tr("Settings", "সেটিংস")}</h1>
        {list(true)}
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto">
        {current ? (
          <Page title={bn ? current.bn : current.en} back={{ label: tr("Settings", "সেটিংস"), to: "settings" }} wide={false}>{current.render()}</Page>
        ) : (
          <>
            <div className="md:hidden"><Page title={tr("Settings", "সেটিংস")} wide={false}>{list(false)}</Page></div>
            <div className="hidden md:block"><Page title={tr("Business profile", "ব্যবসার তথ্য")} wide={false}><BusinessSection /></Page></div>
          </>
        )}
      </div>
    </div>
  );
}

export function NoAccess() {
  const { tr } = useLocale();
  return (
    <Page title={tr("No access", "অনুমতি নেই")} wide={false}>
      <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-700"><Icon name="lock" size={20} /></span>
        <p className="mt-4 text-[14px] text-neutral-700">{tr("Your role doesn't include this page. Ask the shop owner if you need it.", "আপনার রোলে এই পেজ নেই। দরকার হলে দোকান মালিককে বলুন।")}</p>
      </div>
    </Page>
  );
}

/**
 * Form state for one section: loads the saved value and its version, tracks dirty, and saves through a transaction
 * that checks the version. When nothing is being edited, changes saved elsewhere flow in. Sections that are on the
 * server give `remote`, what to send.
 */
export function useSectionForm<T>(section: string, pick: (s: ShopSettings) => T) {
  const { tr } = useLocale();
  const t = useShopTenant();
  const run = useShopRun();
  const toast = useToast();
  const can = useCan();
  const [saving, setSaving] = useState(false);
  const writable = useWritable() && can("settings.manage", { write: true });
  const current = useShop(d => pick(d.settings));
  const version = useShop(d => sectionVersion(d, section));
  const [value, setValue] = useState<T>(current);
  const [base, setBase] = useState(version);
  const dirty = JSON.stringify(value) !== JSON.stringify(current);
  useEffect(() => { if (!dirty) { setValue(current); setBase(version); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [JSON.stringify(current), version]);
  const save = async (tx: (db: ShopDb, v: T, base: number, ctx: Ctx) => ShopDb, msg = tr("Saved", "সেভ হয়েছে"), remote?: (v: T) => unknown): Promise<boolean> => {
    if (saving) return false;
    if (shopConnected && remote) {
      setSaving(true);
      try {
        await saveSection(t, section as SettingsSection, remote(value), base);
        const now = shopStore.get(t);
        setValue(pick(now.settings)); // as the server keeps it
        setBase(sectionVersion(now, section));
        toast(msg);
        return true;
      } catch (e) {
        // somebody else saved first: "Discard" then shows theirs
        if (e instanceof ApiError && e.code === "version_conflict") void refreshAfter(t, ["settings"]);
        toast(errorText(e), "error");
        return false;
      } finally { setSaving(false); }
    }
    try {
      run((d, c) => tx(d, value, base, c));
      setBase(b => b + 1);
      toast(msg);
      return true;
    } catch (e) { toast(errorText(e), "error"); return false; }
  };
  return { value, setValue, dirty, save, saving, discard: () => { setValue(current); setBase(version); }, writable, current };
}
