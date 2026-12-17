// Store settings (docs/phase-F §4.3): name, contact, checkout rules, accounts, SEO and tracking, closed mode, policies.
import { useState } from "react";
import { POLICY_KINDS, type PolicyKind, type StoreSettings } from "@devengine/core/storefront";
import { shopConnected } from "../../data/shop/connected";
import { useSaving } from "../../data/shop/shopActions";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { MoneyInput, Select, StickySaveBar, TextInput, Toggle } from "../../ui/Form";
import { useToast } from "../../ui/Toast";
import { Card, PlanNote, Textarea, useWritable } from "../kit";
import GatewayCard from "./GatewayCard";
import ImageField from "./ImageField";
import { useOnlineStore } from "./store";

export default function StoreSettingsPanel() {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const writable = useWritable();
  const st = useOnlineStore();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const current = st.settings;
  const [s, setS] = useState<StoreSettings>(current);
  const dirty = JSON.stringify(s) !== JSON.stringify(current);
  const c = s.checkout;
  const setC = (p: Partial<StoreSettings["checkout"]>) => setS({ ...s, checkout: { ...c, ...p } });
  const online = can("storefront.online_payment");
  const accounts = can("storefront.customer_accounts");
  const save = () => void saving(async () => { setS((await st.saveSettings(s)).settings); toast(tr("Settings saved", "সেটিংস সেভ হয়েছে")); });
  const POLICY: Record<PolicyKind, string> = { shipping: tr("Shipping", "ডেলিভারি"), returns: tr("Returns & refunds", "ফেরত ও রিফান্ড"), privacy: tr("Privacy", "গোপনীয়তা"), terms: tr("Terms", "শর্তাবলি") };
  return (
    <fieldset disabled={!writable} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("Store", "স্টোর")}>
          <div className="space-y-3">
            <TextInput label={tr("Store name (shown as the logo)", "স্টোরের নাম (লোগো হিসেবে)")} value={s.logoText} onChange={e => setS({ ...s, logoText: e.target.value })} />
            <TextInput label={tr("Tagline", "ট্যাগলাইন")} value={s.tagline} onChange={e => setS({ ...s, tagline: e.target.value })} />
            <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={s.phone} onChange={e => setS({ ...s, phone: e.target.value })} />
            <TextInput label="WhatsApp" inputMode="tel" placeholder="01XXXXXXXXX" value={s.whatsapp} onChange={e => setS({ ...s, whatsapp: e.target.value })} />
            <TextInput label={tr("Messenger link", "মেসেঞ্জার লিংক")} placeholder="https://m.me/yourpage" value={s.messengerUrl} onChange={e => setS({ ...s, messengerUrl: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-3">
              {(["facebook", "instagram", "youtube"] as const).map(k => <TextInput key={k} label={k[0].toUpperCase() + k.slice(1)} value={s.social[k]} onChange={e => setS({ ...s, social: { ...s.social, [k]: e.target.value } })} />)}
            </div>
          </div>
        </Card>
        <Card title={tr("Checkout", "চেকআউট")}>
          <div className="space-y-3">
            <Toggle checked={c.cod} onChange={v => setC({ cod: v })} label={tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")} />
            <Toggle checked={c.online && online} disabled={!online} onChange={v => setC({ online: v })} label={tr("Online payment (bKash, Nagad, card)", "অনলাইন পেমেন্ট (বিকাশ, নগদ, কার্ড)")} description={online ? undefined : tr("Not in your plan", "আপনার প্ল্যানে নেই")} />
            {online && shopConnected && c.online && !st.gateway && <PlanNote>{tr("Connect SSLCommerz below, or customers won't see this choice.", "নিচে SSLCommerz যুক্ত করুন, নাহলে গ্রাহক এই অপশন দেখবেন না।")}</PlanNote>}
            {!online && <PlanNote>{tr("Online payment needs a higher plan.", "অনলাইন পেমেন্টের জন্য বড় প্ল্যান লাগবে।")}</PlanNote>}
            <Select label={tr("Delivery charge in advance (COD)", "আগে ডেলিভারি চার্জ (সিওডি)")} value={c.advanceDeliveryCharge} onChange={v => setC({ advanceDeliveryCharge: v as StoreSettings["checkout"]["advanceDeliveryCharge"] })}
              hint={tr("Risky buyers must verify by OTP or pay the delivery charge first.", "ঝুঁকিপূর্ণ ক্রেতাকে ওটিপি যাচাই বা ডেলিভারি চার্জ আগে দিতে হবে।")}
              options={[{ value: "off", label: tr("Never", "কখনো না") }, { value: "risk_based", label: tr("Only for risky buyers", "শুধু ঝুঁকিপূর্ণ ক্রেতা") }, { value: "always", label: tr("Always", "সবসময়") }]} />
            <Select label={tr("Phone verification (OTP)", "ফোন যাচাই (ওটিপি)")} value={c.otpRequired} onChange={v => setC({ otpRequired: v as StoreSettings["checkout"]["otpRequired"] })}
              options={[{ value: "never", label: tr("Never", "কখনো না") }, { value: "cod_only", label: tr("Cash on delivery orders", "ক্যাশ অন ডেলিভারি অর্ডারে") }, { value: "always", label: tr("Every order", "সব অর্ডারে") }]} />
            <MoneyInput label={tr("Minimum order (0 = none)", "সর্বনিম্ন অর্ডার (০ = নেই)")} paisa={c.minOrder ?? 0} onChange={v => setC({ minOrder: v || null })} />
            <Toggle checked={s.accounts && accounts} disabled={!accounts} onChange={v => setS({ ...s, accounts: v })} label={tr("Customer accounts (sign in by OTP)", "গ্রাহক অ্যাকাউন্ট (ওটিপিতে সাইন ইন)")} description={accounts ? tr("Order history, saved addresses and a wishlist.", "অর্ডার ইতিহাস, ঠিকানা ও পছন্দের তালিকা।") : tr("Not in your plan", "আপনার প্ল্যানে নেই")} />
          </div>
        </Card>
        <Card title={tr("Search engines and tracking", "সার্চ ও ট্র্যাকিং")}>
          <div className="space-y-3">
            <TextInput label={tr("Page title", "পেজ টাইটেল")} value={s.seo.title} onChange={e => setS({ ...s, seo: { ...s.seo, title: e.target.value } })} hint={`${s.seo.title.length}/60`} />
            <Textarea label={tr("Description", "বিবরণ")} value={s.seo.description} onChange={v => setS({ ...s, seo: { ...s.seo, description: v } })} hint={`${s.seo.description.length}/160`} />
            <ImageField label={shopConnected ? tr("Picture when the link is shared", "লিংক শেয়ার করলে যে ছবি") : tr("Share image URL", "শেয়ার ছবির URL")} value={s.seo.ogImage} onChange={v => setS({ ...s, seo: { ...s.seo, ogImage: v } })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label="Facebook Pixel ID" value={s.pixelId} onChange={e => setS({ ...s, pixelId: e.target.value.replace(/\D/g, "") })} />
              <TextInput label="Google Analytics 4 ID" placeholder="G-XXXXXXX" value={s.ga4Id} onChange={e => setS({ ...s, ga4Id: e.target.value.trim() })} />
            </div>
          </div>
        </Card>
        <Card title={tr("Closed mode", "বন্ধ মোড")}>
          <div className="space-y-3">
            <Toggle checked={s.closed.on} onChange={v => setS({ ...s, closed: { ...s.closed, on: v } })} label={tr("Pause new orders", "নতুন অর্ডার বন্ধ")} description={tr("Customers can browse, but checkout is off. Use it for Eid holidays.", "গ্রাহকেরা দেখতে পারবেন কিন্তু অর্ডার করতে পারবেন না। ঈদের ছুটিতে ব্যবহার করুন।")} />
            <TextInput label={tr("Message to show", "যে বার্তা দেখাবে")} value={s.closed.message} onChange={e => setS({ ...s, closed: { ...s.closed, message: e.target.value } })} placeholder={tr("Closed for Eid until the 15th", "১৫ তারিখ পর্যন্ত ঈদের ছুটি")} />
          </div>
        </Card>
      </div>
      <Card title={tr("Policies", "নীতিমালা")} subtitle={tr("Shown at /policies/… and linked from the footer.", "/policies/… এ দেখাবে, ফুটারে লিংক থাকবে।")}>
        <div className="grid gap-3 lg:grid-cols-2">
          {POLICY_KINDS.map(k => <Textarea key={k} label={POLICY[k]} rows={5} value={s.policies[k]} onChange={v => setS({ ...s, policies: { ...s.policies, [k]: v } })} />)}
        </div>
      </Card>
      {shopConnected && <GatewayCard allowed={online} writable={writable} />}
      <StickySaveBar dirty={dirty} saving={busy} onSave={save} onDiscard={() => setS(current)} />
    </fieldset>
  );
}
