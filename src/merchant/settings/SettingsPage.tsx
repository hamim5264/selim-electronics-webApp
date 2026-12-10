import appleLogoImg from "../../../asstes/images/apple-logo.png";
import playstoreImg from "../../../asstes/images/playstore.png";
import { Badge, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { GuestAppConfig } from "../../marketing/brand";
import { Icon, icons } from "../../ui/legacy/icons";
import { SelectField, Toggle } from "../../ui/legacy/blocks";
import { useState } from "react";

export type SettingsSection = "business" | "store" | "branding" | "sales" | "inventory" | "orders" | "delivery" | "payments" | "notifications" | "security";

export const settingsSections: { id: SettingsSection; label: string; icon: string }[] = [
  { id: "business", label: "Business", icon: icons.dashboard },
  { id: "store", label: "Store", icon: icons.pos },
  { id: "branding", label: "Branding", icon: icons.star },
  { id: "sales", label: "Sales", icon: icons.sales },
  { id: "inventory", label: "Inventory", icon: icons.inventory },
  { id: "orders", label: "Orders", icon: icons.orders },
  { id: "delivery", label: "Delivery", icon: icons.delivery },
  { id: "payments", label: "Payments", icon: icons.wallet },
  { id: "notifications", label: "Notifications", icon: icons.bell },
  { id: "security", label: "Security", icon: icons.shield },
];

export function SettingsSectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)]">{title}</div></div>
      <div className="p-5 space-y-4">{children}</div>
    </div>
  );
}

export function SettingsRow({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-8">
      <div className="shrink-0"><div className="text-[13px] font-medium text-[var(--foreground)]">{label}</div>{sub && <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">{sub}</div>}</div>
      <div className="flex-1 max-w-xs text-right">{children}</div>
    </div>
  );
}

export function SettingsPage({ onNavigate: _, guestApp, onGuestAppChange }: { onNavigate: (id: string) => void; guestApp: GuestAppConfig; onGuestAppChange: (next: GuestAppConfig) => void }) {
  const [section, setSection] = useState<SettingsSection>("business");
  const [saved, setSaved] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  // Business info state
  const [biz, setBiz] = useState({ name: "Selim Electronics", phone: "01712 345678", email: "info@selimelectronics.com", address: "Shop 12, Bangla Bazar", city: "Dhaka", country: "Bangladesh" });
  const setBizF = (f: string) => (v: string) => setBiz(p => ({ ...p, [f]: v }));

  // Store state
  const [store, setStore] = useState({ name: "Main Store", address: "Bangla Bazar, Dhaka", phone: "01712 345678", openTime: "09:00", closeTime: "21:00" });
  const setStoreF = (f: string) => (v: string) => setStore(p => ({ ...p, [f]: v }));

  // Sales settings
  const [sales, setSales] = useState({ invoicePrefix: "SE-", receiptPrefix: "RC-", allowDue: true, defaultDiscount: "0", defaultPayment: "Cash" });
  const setSalesF = (f: string) => (v: string | boolean) => setSales(p => ({ ...p, [f]: v }));

  // Inventory settings
  const [inv, setInv] = useState({ lowStockThreshold: "10", allowNegative: false, adjustApproval: false });
  const setInvF = (f: string) => (v: string | boolean) => setInv(p => ({ ...p, [f]: v }));

  // Orders
  const [orders, setOrders] = useState({ autoConfirm: false, allowCancel: true, orderPrefix: "ORD-" });
  const setOrdersF = (f: string) => (v: string | boolean) => setOrders(p => ({ ...p, [f]: v }));

  // Delivery
  const [delivery, setDelivery] = useState({ fee: "100", freeAbove: "2000", method: "Home Delivery" });
  const setDeliveryF = (f: string) => (v: string) => setDelivery(p => ({ ...p, [f]: v }));

  // Notification prefs
  const [notifPrefs, setNotifPrefs] = useState({ newOrder: true, lowStock: true, outOfStock: true, paymentReceived: true, purchaseReceived: true, deliveryUpdate: true });
  const setNotifF = (f: string) => (v: boolean) => setNotifPrefs(p => ({ ...p, [f]: v }));

  const handleSave = () => { setSaved(true); setTimeout(() => setSaved(false), 3000); };

  const renderSection = () => {
    switch (section) {
      case "business": return (
        <SettingsSectionCard title="Business information">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Business Name" value={biz.name} onChange={e => setBizF("name")(e.target.value)} />
            <Input label="Phone" value={biz.phone} onChange={e => setBizF("phone")(e.target.value)} />
            <Input label="Email" type="email" value={biz.email} onChange={e => setBizF("email")(e.target.value)} />
            <Input label="City" value={biz.city} onChange={e => setBizF("city")(e.target.value)} />
          </div>
          <Input label="Address" value={biz.address} onChange={e => setBizF("address")(e.target.value)} />
          <SelectField label="Country" value={biz.country} onChange={setBizF("country")} options={[{ value: "Bangladesh", label: "Bangladesh" }]} />
        </SettingsSectionCard>
      );

      case "store": return (
        <SettingsSectionCard title="Store information">
          <Input label="Store Name" value={store.name} onChange={e => setStoreF("name")(e.target.value)} />
          <Input label="Store Address" value={store.address} onChange={e => setStoreF("address")(e.target.value)} />
          <Input label="Store Phone" value={store.phone} onChange={e => setStoreF("phone")(e.target.value)} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Opening Time" type="time" value={store.openTime} onChange={e => setStoreF("openTime")(e.target.value)} />
            <Input label="Closing Time" type="time" value={store.closeTime} onChange={e => setStoreF("closeTime")(e.target.value)} />
          </div>
        </SettingsSectionCard>
      );

      case "branding": return (
        <div className="space-y-4">
          <SettingsSectionCard title="Logo">
            <div className="flex items-center gap-6">
              <div className="h-20 w-20 rounded-xl border-2 border-dashed border-[var(--border)] flex items-center justify-center bg-[var(--secondary)]">
                <div className="text-center"><div className="text-[10px] font-bold tracking-widest text-[var(--foreground)]">SE</div><div className="text-[8px] text-[var(--muted-foreground)]">Logo</div></div>
              </div>
              <div className="space-y-2">
                <div className="flex gap-2"><Btn variant="secondary" size="sm">Update Logo</Btn><Btn variant="ghost" size="sm">Remove</Btn></div>
                <div className="text-[11px] text-[var(--muted-foreground)]">PNG, SVG, or JPG · Recommended 512×512px</div>
              </div>
            </div>
          </SettingsSectionCard>
          <SettingsSectionCard title="Brand identity">
            <Input label="Business Name (Display)" value={biz.name} onChange={e => setBizF("name")(e.target.value)} />
            <div>
              <div className="text-[11px] font-medium text-[var(--muted-foreground)] mb-1.5">Short description</div>
              <textarea defaultValue="Electronics retail and distribution — Dhaka, Bangladesh." rows={2} className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
            </div>
          </SettingsSectionCard>
        </div>
      );

      case "public-site" as SettingsSection: return (
        <div className="space-y-4">
          <SettingsSectionCard title="Landing page footer">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--secondary)] p-4"><div className="flex items-start justify-between gap-4"><div><div className="text-[13px] font-semibold text-[var(--foreground)]">Public information centre</div><p className="mt-1 text-[12px] leading-relaxed text-[var(--muted-foreground)]">Manage the company, support and legal destinations shown in the public landing-page footer.</p></div><Badge variant="success" dot>Published</Badge></div></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[{ label: "About us", sub: "Company story and positioning" }, { label: "Journal", sub: "News, guides and retail insights" }, { label: "Contact", sub: "Business and sales contact details" }, { label: "Support centre", sub: "Customer and workspace support guidance" }, { label: "Privacy policy", sub: "Data and privacy notice" }, { label: "Terms of service", sub: "Service terms and conditions" }, { label: "Cookie notice", sub: "Cookie preference information" }, { label: "Accessibility", sub: "Accessibility commitment and feedback" }].map(item => <div key={item.label} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-4 py-3"><div><div className="text-[13px] font-medium text-[var(--foreground)]">{item.label}</div><div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{item.sub}</div></div><Toggle checked={true} onChange={() => {}} /></div>)}
            </div>
            <div className="flex flex-wrap justify-end gap-2"><Btn variant="secondary" size="sm">Preview public site</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.check} size={13} />}>Save footer changes</Btn></div>
          </SettingsSectionCard>
          <SettingsSectionCard title="Support & contact details">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Input label="Support email" value="support@selimelectronics.com" readOnly /><Input label="Contact email" value="hello@selimelectronics.com" readOnly /></div>
            <Input label="Footer status message" value="Systems operational" readOnly />
            <div className="rounded-lg border border-[var(--info-border)] bg-[var(--info-bg)] px-4 py-3 text-[12px] leading-relaxed text-[var(--info)]">Changes here will be published to the public landing footer after the workspace is connected to the production content service.</div>
          </SettingsSectionCard>
          <SettingsSectionCard title="Branded customer-app add-on">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--secondary)] p-4"><div className="flex items-center gap-3"><img src={playstoreImg} alt="" className="h-8 w-8 object-contain" /><img src={appleLogoImg} alt="" className="h-8 w-8 object-contain" /><div><div className="text-[13px] font-semibold text-[var(--foreground)]">Customer app availability</div><div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">This is a paid add-on managed by DevEngine. Once enabled, your business can publish its own Google Play and App Store links; until then, visitors see your formal availability message.</div></div></div></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Input label="Google Play URL" value={guestApp.playStoreUrl} onChange={e => onGuestAppChange({ ...guestApp, playStoreUrl: e.target.value })} placeholder="https://play.google.com/..." /><Input label="App Store URL" value={guestApp.appStoreUrl} onChange={e => onGuestAppChange({ ...guestApp, appStoreUrl: e.target.value })} placeholder="https://apps.apple.com/..." /></div>
            <div><label className="mb-1.5 block text-[13px] font-medium text-[var(--foreground)]">Unavailable button message</label><textarea value={guestApp.unavailableMessage} onChange={e => onGuestAppChange({ ...guestApp, unavailableMessage: e.target.value })} rows={3} className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-[13px] text-[var(--foreground)] focus:border-[var(--foreground)] focus:outline-none" /></div>
            <div className="flex justify-end"><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.check} size={13} />}>Save guest app settings</Btn></div>
          </SettingsSectionCard>
        </div>
      );

      case "sales": return (
        <SettingsSectionCard title="Sales settings">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Invoice prefix" value={sales.invoicePrefix} onChange={e => setSalesF("invoicePrefix")(e.target.value)} />
            <Input label="Receipt prefix" value={sales.receiptPrefix} onChange={e => setSalesF("receiptPrefix")(e.target.value)} />
          </div>
          <SelectField label="Default payment method" value={sales.defaultPayment} onChange={setSalesF("defaultPayment")} options={[{ value: "Cash", label: "Cash" }, { value: "bKash", label: "bKash" }, { value: "Nagad", label: "Nagad" }, { value: "Bank", label: "Bank Transfer" }]} />
          <Input label="Default discount (%)" value={sales.defaultDiscount} onChange={e => setSalesF("defaultDiscount")(e.target.value)} />
          <SettingsRow label="Allow customer due" sub="Let customers make purchases on credit"><Toggle checked={sales.allowDue} onChange={v => setSalesF("allowDue")(v)} /></SettingsRow>
        </SettingsSectionCard>
      );

      case "inventory": return (
        <SettingsSectionCard title="Inventory settings">
          <Input label="Low stock threshold" value={inv.lowStockThreshold} onChange={e => setInvF("lowStockThreshold")(e.target.value)} />
          <SettingsRow label="Allow negative stock" sub="Let stock go below zero during sales"><Toggle checked={inv.allowNegative as boolean} onChange={v => setInvF("allowNegative")(v)} /></SettingsRow>
          <SettingsRow label="Stock adjustment approval" sub="Require manager approval for manual adjustments"><Toggle checked={inv.adjustApproval as boolean} onChange={v => setInvF("adjustApproval")(v)} /></SettingsRow>
        </SettingsSectionCard>
      );

      case "orders": return (
        <SettingsSectionCard title="Order settings">
          <Input label="Order number prefix" value={orders.orderPrefix} onChange={e => setOrdersF("orderPrefix")(e.target.value)} />
          <SettingsRow label="Auto-confirm online orders" sub="Automatically move new orders to Confirmed"><Toggle checked={orders.autoConfirm as boolean} onChange={v => setOrdersF("autoConfirm")(v)} /></SettingsRow>
          <SettingsRow label="Allow order cancellation" sub="Let staff cancel confirmed orders"><Toggle checked={orders.allowCancel as boolean} onChange={v => setOrdersF("allowCancel")(v)} /></SettingsRow>
        </SettingsSectionCard>
      );

      case "delivery": return (
        <SettingsSectionCard title="Delivery settings">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Default delivery fee (৳)" value={delivery.fee} onChange={e => setDeliveryF("fee")(e.target.value)} />
            <Input label="Free delivery above (৳)" value={delivery.freeAbove} onChange={e => setDeliveryF("freeAbove")(e.target.value)} />
          </div>
          <SelectField label="Default delivery method" value={delivery.method} onChange={setDeliveryF("method")} options={[{ value: "Home Delivery", label: "Home Delivery" }, { value: "Store Pickup", label: "Store Pickup" }]} />
        </SettingsSectionCard>
      );

      case "payments": return (
        <div className="space-y-4">
          <SettingsSectionCard title="Online payment gateway">
            <div className="flex items-center justify-between p-4 border border-[var(--border)] rounded-lg">
              <div><div className="text-[13px] font-semibold text-[var(--foreground)]">SSLCommerz</div><div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Online customer payments</div></div>
              <Badge variant="success" dot>Configured</Badge>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] px-4 py-3 text-[12px] text-[var(--muted-foreground)]">API credentials are stored securely and not visible here. Contact support to update gateway configuration.</div>
          </SettingsSectionCard>
          <SettingsSectionCard title="Offline payment methods">
            <div className="space-y-2">
              {["Cash", "Bank Transfer", "bKash", "Nagad"].map(m => (
                <div key={m} className="flex items-center justify-between py-2 border-b border-[var(--border)] last:border-b-0 text-[13px]"><span className="font-medium text-[var(--foreground)]">{m}</span><Badge variant="success" dot>Enabled</Badge></div>
              ))}
            </div>
          </SettingsSectionCard>
        </div>
      );

      case "notifications": return (
        <SettingsSectionCard title="Notification preferences">
          <div className="space-y-4">
            {[
              { key: "newOrder", label: "New online order", sub: "Alert when a new order is placed" },
              { key: "lowStock", label: "Low stock", sub: "Alert when product reaches threshold" },
              { key: "outOfStock", label: "Out of stock", sub: "Alert when product reaches zero" },
              { key: "paymentReceived", label: "Payment received", sub: "Alert when customer payment is recorded" },
              { key: "purchaseReceived", label: "Purchase received", sub: "Alert when a purchase order is received" },
              { key: "deliveryUpdate", label: "Delivery update", sub: "Alert on delivery status changes" },
            ].map(({ key, label, sub }) => (
              <SettingsRow key={key} label={label} sub={sub}>
                <Toggle checked={(notifPrefs as any)[key] as boolean} onChange={v => setNotifF(key)(v)} />
              </SettingsRow>
            ))}
          </div>
        </SettingsSectionCard>
      );

      case "security": return (
        <div className="space-y-4">
          <SettingsSectionCard title="Password">
            <Input label="Current password" type="password" placeholder="••••••••" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="New password" type="password" placeholder="••••••••" />
              <Input label="Confirm new password" type="password" placeholder="••••••••" />
            </div>
            <div className="flex justify-end"><Btn variant="primary" size="sm">Update password</Btn></div>
          </SettingsSectionCard>
          <SettingsSectionCard title="Sessions & security">
            <SettingsRow label="Two-step verification" sub="Add an extra layer of login security"><Toggle checked={false} onChange={() => {}} /></SettingsRow>
            <div className="border border-[var(--border)] rounded-lg p-4">
              <div className="text-[12px] font-semibold text-[var(--foreground)] mb-3">Active sessions</div>
              <div className="space-y-2">
                {[{ device: "Chrome · Windows 11", loc: "Dhaka, BD", time: "Current session", active: true }, { device: "Firefox · Windows 10", loc: "Dhaka, BD", time: "2 hr ago", active: false }].map(s => (
                  <div key={s.device} className="flex items-center justify-between text-[12px]">
                    <div><div className="font-medium text-[var(--foreground)]">{s.device}</div><div className="text-[var(--muted-foreground)]">{s.loc} · {s.time}</div></div>
                    {s.active ? <Badge variant="success" dot>Current</Badge> : <button className="text-[var(--error)] hover:text-[var(--error)] text-[11px]">Revoke</button>}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end"><Btn variant="ghost" size="sm" onClick={() => {}}>Sign out all other sessions</Btn></div>
          </SettingsSectionCard>
        </div>
      );
    }
  };

  return (
    <div className="flex-1 overflow-hidden flex">
      {/* Settings sidebar nav */}
      <div className="w-44 shrink-0 border-r border-[var(--border)] bg-[var(--secondary)] py-4 overflow-y-auto">
        <div className="px-3 mb-2 text-[9px] font-bold uppercase tracking-[0.12em] text-[var(--muted-foreground)]">Settings</div>
        {settingsSections.map(s => (
          <button key={s.id} onClick={() => setSection(s.id)} className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] transition-colors rounded-lg mx-0 ${section === s.id ? "bg-[var(--background)] text-[var(--foreground)] font-medium shadow-sm border border-[var(--border)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--background)]"}`} style={{ margin: "0 4px 2px", width: "calc(100% - 8px)" }}>
            <span className={section === s.id ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"}><Icon d={s.icon} size={13} /></span>
            {s.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-[640px] space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div><h1 className="text-[22px] font-bold text-[var(--foreground)] tracking-tight">Settings</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Manage your business configuration and system preferences.</p></div>
          </div>
          {renderSection()}
          <div className="flex items-center justify-between pt-2">
            <Btn variant="ghost" size="sm" onClick={() => setDiscardOpen(true)}>Discard changes</Btn>
            <div className="flex items-center gap-3">
              {saved && <span className="text-[12px] text-[var(--success)]">Changes saved successfully.</span>}
              <Btn variant="primary" onClick={handleSave} iconLeft={<Icon d={icons.check} size={13} />}>Save Changes</Btn>
            </div>
          </div>
        </div>
      </div>

      <Modal open={discardOpen} onClose={() => setDiscardOpen(false)} title="Discard unsaved changes?" size="sm">
        <p className="text-[13px] text-[var(--muted-foreground)] mb-5">Your unsaved changes will be lost. This cannot be undone.</p>
        <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setDiscardOpen(false)}>Keep Editing</Btn><Btn variant="destructive" onClick={() => { setDiscardOpen(false); }}>Discard Changes</Btn></div>
      </Modal>
    </div>
  );
}

// MODULE PLACEHOLDER
// ══════════════════════════════════════════════════════════════════════════════
