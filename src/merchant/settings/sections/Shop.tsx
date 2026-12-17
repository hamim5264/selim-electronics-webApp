// Settings: business profile, branches and registers, tax and VAT, payment methods (docs/phase-G §3).
import { useState } from "react";
import { DIVISIONS, UPAZILAS } from "../../../data/bdAddress";
import { mockStore } from "../../../data/mock/store";
import { useShopRun } from "../../../data/shop/actions";
import { BIN_RE, VAT_RATES, saveSettingsTx, savePaymentsTx, saveTaxTx } from "../../../data/shop/config";
import { fail } from "../../../data/shop/base";
import { shopConnected } from "../../../data/shop/connected";
import { useShop } from "../../../data/shop/store";
import type { ShopSettings, Tender, VatStatus, WalletKey } from "../../../data/shop/types";
import type { Branch, Register, Vertical } from "../../../data/types";
import { useEntitlement } from "../../../entitlements";
import { useLocale } from "../../../i18n";
import { toAsciiDigits } from "../../../i18n/format";
import Button, { IconButton } from "../../../ui/Button";
import Icon from "../../../ui/Icon";
import { StatusBadge } from "../../../ui/Display";
import { MoneyInput, Select, StickySaveBar, TextInput, Toggle } from "../../../ui/Form";
import { Dialog } from "../../../ui/Sheet";
import { useConfirm } from "../../../ui/Confirm";
import { useToast } from "../../../ui/Toast";
import { VERTICAL_LABEL } from "../../../workspace/kit";
import { Card, PlanNote, useMerchantNav } from "../../kit";
import { useSectionForm } from "..";
import { shrink, toDataUrl } from "../../../ui/picture";
import PicturePicker from "../../../ui/PicturePicker";

const DAYS: [string, string][] = [["Sunday", "রবিবার"], ["Monday", "সোমবার"], ["Tuesday", "মঙ্গলবার"], ["Wednesday", "বুধবার"], ["Thursday", "বৃহস্পতিবার"], ["Friday", "শুক্রবার"], ["Saturday", "শনিবার"]];
const PHONE_RE = /^(?:\+?880|0)1[3-9]\d{8}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const Err = ({ children }: { children?: string | null }) => (children ? <p role="alert" className="text-[12.5px] font-medium text-red-600">{children}</p> : null);

// ── business ─────────────────────────────────────────────────────────────────────
type Biz = Pick<ShopSettings, "nameEn" | "nameBn" | "logo" | "favicon" | "phone" | "address" | "business">;
export function BusinessSection() {
  const { tr, bn } = useLocale();
  const { tenant } = useEntitlement();
  const f = useSectionForm<Biz & { vertical: string }>("business", s => ({ nameEn: s.nameEn, nameBn: s.nameBn, logo: s.logo, favicon: s.favicon, phone: s.phone, address: s.address, business: s.business, vertical: "" }));
  const vertical = useShop(d => d.vertical);
  const [v, setV] = [f.value, f.setValue];
  const vert = v.vertical || vertical;
  const b = v.business;
  const setB = (p: Partial<typeof b>) => setV({ ...v, business: { ...b, ...p } });
  const errors = {
    nameEn: !v.nameEn.trim() ? tr("Enter the shop name", "দোকানের নাম দিন") : null,
    phone: v.phone && !PHONE_RE.test(v.phone.replace(/[\s-]/g, "")) ? tr("Check the phone number", "ফোন নম্বর যাচাই করুন") : null,
    email: b.email && !EMAIL_RE.test(b.email) ? tr("Check the email", "ইমেইল যাচাই করুন") : null,
    hours: b.hours.some(h => !h.closed && h.open >= h.close) ? tr("Closing time must be after opening time", "বন্ধের সময় খোলার পরে হতে হবে") : null,
  };
  const bad = Object.values(errors).some(Boolean);
  const save = async () => {
    if (bad) return;
    const ok = await f.save((d, x, base, c) => {
      const { vertical: nv, ...rest } = x;
      const next = saveSettingsTx(d, "business", rest, base, c);
      return nv && nv !== d.vertical ? { ...next, vertical: nv } : next;
    }, undefined, ({ vertical: _, ...rest }) => rest);
    if (ok && !shopConnected) mockStore.updateTenant(tenant.slug, t => ({ ...t, name: v.nameEn.trim(), nameBn: v.nameBn.trim() || t.nameBn, vertical: (vert as Vertical) ?? t.vertical, ownerName: b.ownerName.trim() || t.ownerName }));
  };
  // kept in the settings themselves, so receipts print without a connection: small enough for that
  const pick = (k: "logo" | "favicon") => async (file: File) => {
    const size = k === "logo" ? { w: 600, h: 300 } : { w: 192, h: 192 };
    let url = await toDataUrl(await shrink(file, { ...size, type: "image/png" }));
    if (url.length > 400_000) url = await toDataUrl(await shrink(file, { ...size, type: "image/jpeg" })); // a photo, not a drawing
    setV(x => ({ ...x, [k]: url }));
  };
  const words = { upload: tr("Upload", "আপলোড"), change: tr("Change", "বদলান"), remove: tr("Remove", "সরান"), unreadable: tr("This file isn't a picture we can read. Use a JPG, PNG or WebP.", "এই ফাইলটি পড়া যায় না। JPG, PNG বা WebP দিন।") };
  const tile = (src: string | undefined, small = false) => (
    <span className={`flex items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 ${small ? "h-16 w-16 p-2.5" : "h-16 w-24 p-1.5"}`}>
      {src ? <img src={src} alt="" className="h-full w-full object-contain" /> : <span className="text-[20px] font-bold text-neutral-400">{v.nameEn.slice(0, 1)}</span>}
    </span>
  );
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Shop", "দোকান")}>
        <div className="space-y-3">
          <div className="grid gap-5 sm:grid-cols-2">
            <PicturePicker label={tr("Logo", "লোগো")} has={!!v.logo} preview={tile(v.logo)} text={words} onPick={pick("logo")} onRemove={() => setV({ ...v, logo: undefined })}
              hint={tr("On your website, receipts and invoices, and when somebody shares your link.", "আপনার ওয়েবসাইট, রসিদ ও চালানে, আর কেউ লিংক শেয়ার করলে দেখাবে।")} />
            <PicturePicker label={tr("Tab icon (favicon)", "ট্যাব আইকন (ফেভিকন)")} has={!!v.favicon} preview={tile(v.favicon, true)} text={words} onPick={pick("favicon")} onRemove={() => setV({ ...v, favicon: undefined })}
              hint={tr("The small square picture in the browser tab of your website. Without one, your logo is used.", "ওয়েবসাইটের ব্রাউজার ট্যাবে ছোট চারকোনা ছবি। না দিলে লোগো দেখাবে।")} />
          </div>
          <p className="text-[12px] text-neutral-500">{tr("Press Save to show them to everybody.", "সবাইকে দেখাতে সেভ চাপুন।")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label={tr("Shop name (English)", "দোকানের নাম (ইংরেজি)")} value={v.nameEn} onChange={e => setV({ ...v, nameEn: e.target.value })} error={errors.nameEn ?? undefined} />
            <TextInput label={tr("Shop name (Bangla)", "দোকানের নাম (বাংলা)")} value={v.nameBn} onChange={e => setV({ ...v, nameBn: e.target.value })} />
            <TextInput label={tr("Legal name", "আইনি নাম")} value={b.legalName} onChange={e => setB({ legalName: e.target.value })} />
            <TextInput label={tr("Trade licence number", "ট্রেড লাইসেন্স নম্বর")} value={b.tradeLicence} onChange={e => setB({ tradeLicence: toAsciiDigits(e.target.value) })} />
            <TextInput label={tr("Owner", "মালিক")} value={b.ownerName} onChange={e => setB({ ownerName: e.target.value })} />
            {!shopConnected && <Select label={tr("Business type", "ব্যবসার ধরন")} value={vert} onChange={x => setV({ ...v, vertical: x })} options={Object.entries(VERTICAL_LABEL).map(([value, label]) => ({ value, label }))} />}
            <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={v.phone} onChange={e => setV({ ...v, phone: toAsciiDigits(e.target.value) })} error={errors.phone ?? undefined} />
            <TextInput label={tr("Email", "ইমেইল")} type="email" value={b.email} onChange={e => setB({ email: e.target.value.trim() })} error={errors.email ?? undefined} />
          </div>
        </div>
      </Card>
      <Card title={tr("Address", "ঠিকানা")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={tr("Division", "বিভাগ")} value={v.address.division} onChange={x => setV({ ...v, address: { ...v.address, division: x, district: "", upazila: "" } })} options={[{ value: "", label: tr("Choose…", "বাছুন…") }, ...Object.keys(DIVISIONS).map(d => ({ value: d, label: d }))]} />
          <Select label={tr("District", "জেলা")} value={v.address.district} onChange={x => setV({ ...v, address: { ...v.address, district: x, upazila: "" } })} options={[{ value: "", label: tr("Choose…", "বাছুন…") }, ...(DIVISIONS[v.address.division] ?? []).map(d => ({ value: d, label: d }))]} />
          {UPAZILAS[v.address.district]
            ? <Select label={tr("Upazila / thana", "উপজেলা / থানা")} value={v.address.upazila} onChange={x => setV({ ...v, address: { ...v.address, upazila: x } })} options={[{ value: "", label: tr("Choose…", "বাছুন…") }, ...UPAZILAS[v.address.district].map(u => ({ value: u, label: u }))]} />
            : <TextInput label={tr("Upazila / thana", "উপজেলা / থানা")} value={v.address.upazila} onChange={e => setV({ ...v, address: { ...v.address, upazila: e.target.value } })} />}
          <TextInput label={tr("Area, road, market", "এলাকা, রোড, মার্কেট")} value={v.address.area} onChange={e => setV({ ...v, address: { ...v.address, area: e.target.value } })} />
        </div>
      </Card>
      <Card title={tr("Opening hours", "খোলার সময়")} subtitle={tr("Shown on the online store and receipts.", "অনলাইন স্টোর ও রসিদে দেখাবে।")}>
        <ul className="divide-y divide-neutral-100">
          {b.hours.map((h, i) => (
            <li key={h.day} className="flex flex-wrap items-center gap-3 py-2">
              <span className="w-28 text-[13.5px] font-medium">{bn ? DAYS[h.day][1] : DAYS[h.day][0]}</span>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="h-5 w-5 accent-black" checked={!h.closed} onChange={e => setB({ hours: b.hours.map((x, j) => (j === i ? { ...x, closed: !e.target.checked } : x)) })} />{h.closed ? tr("Closed", "বন্ধ") : tr("Open", "খোলা")}</label>
              {!h.closed && (
                <span className="flex items-center gap-2">
                  <input type="time" aria-label={tr("Opens", "খোলে")} value={h.open} onChange={e => setB({ hours: b.hours.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)) })} className="h-10 rounded-xl border border-neutral-200 px-2 text-[13.5px]" />
                  <span className="text-neutral-400">–</span>
                  <input type="time" aria-label={tr("Closes", "বন্ধ হয়")} value={h.close} onChange={e => setB({ hours: b.hours.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)) })} className="h-10 rounded-xl border border-neutral-200 px-2 text-[13.5px]" />
                </span>
              )}
            </li>
          ))}
        </ul>
        <Err>{errors.hours}</Err>
      </Card>
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={save} onDiscard={f.discard} />
    </fieldset>
  );
}

// ── branches and registers (tenant records: limit.branches / limit.registers) ──────
export function BranchesSection() {
  const { tr, bn } = useLocale();
  const ent = useEntitlement();
  const { tenant } = ent;
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const printers = useShop(d => d.settings.printers);
  const sales = useShop(d => d.sales);
  const levels = useShop(d => d.levels);
  const sessions = useShop(d => d.sessions);
  const writable = ent.effective.mode === "full";
  const [edit, setEdit] = useState<Partial<Branch> | null>(null);
  const [reg, setReg] = useState<Partial<Register> | null>(null);
  const maxB = ent.effective.limits["limit.branches"], maxR = ent.effective.limits["limit.registers"];
  const canAddBranch = ent.can("branches.multi") ? maxB === -1 || tenant.branches.length < maxB : tenant.branches.length < 1;
  const canAddReg = maxR === -1 || tenant.registers.length < maxR;
  const upd = (fn: (b: Branch[], r: Register[]) => { branches: Branch[]; registers: Register[] }) => mockStore.updateTenant(tenant.slug, t => ({ ...t, ...fn(t.branches, t.registers) }));

  const saveBranch = () => {
    const e = edit!;
    if (!e.nameEn?.trim()) { toast(tr("Enter the branch name", "শাখার নাম দিন"), "error"); return; }
    if (e.phone && !PHONE_RE.test(e.phone)) { toast(tr("Check the phone number", "ফোন নম্বর যাচাই করুন"), "error"); return; }
    const id = e.id ?? `br_${Date.now().toString(36)}`;
    const row: Branch = { id, nameEn: e.nameEn.trim(), nameBn: e.nameBn?.trim() || e.nameEn.trim(), kind: e.kind ?? "store", district: e.district ?? tenant.district, address: e.address ?? "", phone: e.phone ?? "", onlineDefault: !!e.onlineDefault, isDefault: e.isDefault };
    upd((bs, rs) => ({ branches: (e.id ? bs.map(x => (x.id === id ? row : x)) : [...bs, row]).map(x => (row.onlineDefault && x.id !== id ? { ...x, onlineDefault: false } : x)), registers: rs }));
    if (!e.id) run(d => ({ ...d, branchIds: [...d.branchIds, id] }));
    mockStore.updateTenant(tenant.slug, t => ({ ...t, usage: { ...t.usage, "limit.branches": t.branches.length } }));
    toast(tr("Branch saved", "শাখা সেভ হয়েছে")); setEdit(null);
  };
  const removeBranch = async (b: Branch) => {
    const used = sales.some(s => s.branchId === b.id) || Object.entries(levels).some(([k, l]) => k.endsWith(`|${b.id}`) && l.onHand !== 0);
    if (used) { toast(tr("This branch has sales or stock, so it stays. Move its stock first.", "এই শাখায় বিক্রি বা স্টক আছে, তাই রাখা হলো।"), "error"); return; }
    if (tenant.branches.length <= 1) { toast(tr("A shop needs at least one branch", "অন্তত একটি শাখা লাগবে"), "error"); return; }
    if (!(await confirm({ title: tr(`Delete ${b.nameEn}?`, `${b.nameBn} মুছবেন?`), body: tr("Its registers are removed too.", "এর কাউন্টারগুলোও মুছে যাবে।"), confirmLabel: tr("Delete branch", "শাখা মুছুন"), tone: "danger" }))) return;
    upd((bs, rs) => ({ branches: bs.filter(x => x.id !== b.id), registers: rs.filter(r => r.branchId !== b.id) }));
    run(d => ({ ...d, branchIds: d.branchIds.filter(x => x !== b.id) }));
  };
  const saveReg = () => {
    const r = reg!;
    if (!r.name?.trim() || !r.branchId) { toast(tr("Name the register and pick its branch", "কাউন্টারের নাম ও শাখা দিন"), "error"); return; }
    const id = r.id ?? `reg_${Date.now().toString(36)}`;
    const row: Register = { id, branchId: r.branchId, name: r.name.trim(), printerId: r.printerId ?? null };
    upd((bs, rs) => ({ branches: bs, registers: r.id ? rs.map(x => (x.id === id ? row : x)) : [...rs, row] }));
    mockStore.updateTenant(tenant.slug, t => ({ ...t, usage: { ...t.usage, "limit.registers": t.registers.length } }));
    toast(tr("Register saved", "কাউন্টার সেভ হয়েছে")); setReg(null);
  };
  const removeReg = async (r: Register) => {
    if (sessions.some(s => s.registerId === r.id && s.status === "open")) { toast(tr("Close this register's session first", "আগে কাউন্টারের সেশন বন্ধ করুন"), "error"); return; }
    if (!(await confirm({ title: tr(`Remove ${r.name}?`, `${r.name} সরাবেন?`), body: tr("Past sales keep their register name.", "আগের বিক্রিতে কাউন্টারের নাম থাকবে।"), confirmLabel: tr("Remove", "সরান"), tone: "danger" }))) return;
    upd((bs, rs) => ({ branches: bs, registers: rs.filter(x => x.id !== r.id) }));
  };
  return (
    <div className="space-y-4">
      <Card title={tr("Branches", "শাখা")} subtitle={maxB === -1 ? tr("Unlimited on your plan", "আপনার প্ল্যানে সীমাহীন") : tr(`${tenant.branches.length} of ${maxB} on your plan`, `প্ল্যানে ${maxB}টির মধ্যে ${tenant.branches.length}টি`)}
        actions={writable && (canAddBranch ? <Button size="sm" icon="plus" onClick={() => setEdit({ kind: "store" })}>{tr("Add branch", "শাখা যোগ")}</Button> : <PlanNote>{ent.can("branches.multi") ? tr("Branch limit reached", "শাখার সীমা শেষ") : tr("More branches need a higher plan", "বেশি শাখার জন্য বড় প্ল্যান")}</PlanNote>)} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {tenant.branches.map(b => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100"><Icon2 name={b.kind === "warehouse" ? "package" : "store"} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">{bn ? b.nameBn : b.nameEn}
                  <StatusBadge tone="neutral" dot={false}>{b.kind === "warehouse" ? tr("Warehouse", "গুদাম") : tr("Store", "দোকান")}</StatusBadge>
                  {b.onlineDefault && <StatusBadge tone="brand" dot={false}>{tr("Online orders", "অনলাইন অর্ডার")}</StatusBadge>}
                </div>
                <div className="truncate text-[12.5px] text-neutral-500">{[b.address, b.district, b.phone].filter(Boolean).join(" · ")} · {tenant.registers.filter(r => r.branchId === b.id).length} {tr("registers", "কাউন্টার")}</div>
              </div>
              {writable && <><IconButton icon="sliders" label={tr("Edit", "এডিট")} onClick={() => setEdit(b)} /><IconButton icon="trash" label={tr("Delete", "মুছুন")} onClick={() => removeBranch(b)} /></>}
            </li>
          ))}
        </ul>
      </Card>
      <Card title={tr("Registers", "কাউন্টার")} subtitle={maxR === -1 ? tr("Unlimited on your plan", "আপনার প্ল্যানে সীমাহীন") : tr(`${tenant.registers.length} of ${maxR} on your plan`, `প্ল্যানে ${maxR}টির মধ্যে ${tenant.registers.length}টি`)}
        actions={writable && (canAddReg ? <Button size="sm" icon="plus" onClick={() => setReg({ branchId: tenant.branches[0]?.id })}>{tr("Add register", "কাউন্টার যোগ")}</Button> : <PlanNote>{tr("Register limit reached", "কাউন্টারের সীমা শেষ")}</PlanNote>)} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {tenant.registers.map(r => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold">{r.name}</div>
                <div className="truncate text-[12.5px] text-neutral-500">{(() => { const b = tenant.branches.find(x => x.id === r.branchId); return b ? (bn ? b.nameBn : b.nameEn) : ""; })()} · {printers.find(p => p.id === r.printerId)?.name ?? tr("No printer linked", "প্রিন্টার যুক্ত নেই")}</div>
              </div>
              {writable && <><IconButton icon="sliders" label={tr("Edit", "এডিট")} onClick={() => setReg(r)} /><IconButton icon="trash" label={tr("Remove", "সরান")} onClick={() => removeReg(r)} /></>}
            </li>
          ))}
        </ul>
      </Card>
      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={edit.id ? tr("Edit branch", "শাখা এডিট") : tr("New branch", "নতুন শাখা")}
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>{tr("Cancel", "বাতিল")}</Button><Button onClick={saveBranch}>{tr("Save", "সেভ")}</Button></>}>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Name (English)", "নাম (ইংরেজি)")} value={edit.nameEn ?? ""} onChange={e => setEdit({ ...edit, nameEn: e.target.value })} />
              <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={edit.nameBn ?? ""} onChange={e => setEdit({ ...edit, nameBn: e.target.value })} />
            </div>
            <Select label={tr("Kind", "ধরন")} value={edit.kind ?? "store"} onChange={x => setEdit({ ...edit, kind: x as Branch["kind"] })} options={[{ value: "store", label: tr("Store (sells)", "দোকান (বিক্রি হয়)") }, { value: "warehouse", label: tr("Warehouse (stock only)", "গুদাম (শুধু স্টক)") }]} />
            <TextInput label={tr("Address", "ঠিকানা")} value={edit.address ?? ""} onChange={e => setEdit({ ...edit, address: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("District", "জেলা")} value={edit.district ?? ""} onChange={e => setEdit({ ...edit, district: e.target.value })} />
              <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={edit.phone ?? ""} onChange={e => setEdit({ ...edit, phone: toAsciiDigits(e.target.value) })} />
            </div>
            <Toggle checked={!!edit.onlineDefault} onChange={x => setEdit({ ...edit, onlineDefault: x })} label={tr("Ships online orders", "অনলাইন অর্ডার পাঠায়")} description={tr("The default branch for packing online orders.", "অনলাইন অর্ডার প্যাক করার মূল শাখা।")} />
          </div>
        </Dialog>
      )}
      {reg && (
        <Dialog open onClose={() => setReg(null)} title={reg.id ? tr("Edit register", "কাউন্টার এডিট") : tr("New register", "নতুন কাউন্টার")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setReg(null)}>{tr("Cancel", "বাতিল")}</Button><Button onClick={saveReg}>{tr("Save", "সেভ")}</Button></>}>
          <div className="space-y-3">
            <TextInput label={tr("Name", "নাম")} value={reg.name ?? ""} onChange={e => setReg({ ...reg, name: e.target.value })} placeholder={tr("Counter 2", "কাউন্টার ২")} />
            <Select label={tr("Branch", "শাখা")} value={reg.branchId ?? ""} onChange={x => setReg({ ...reg, branchId: x })} options={tenant.branches.filter(b => b.kind === "store").map(b => ({ value: b.id, label: bn ? b.nameBn : b.nameEn }))} />
            <Select label={tr("Receipt printer", "রসিদ প্রিন্টার")} value={reg.printerId ?? ""} onChange={x => setReg({ ...reg, printerId: x || null })} options={[{ value: "", label: tr("None", "নেই") }, ...printers.map(p => ({ value: p.id, label: p.name }))]} />
          </div>
        </Dialog>
      )}
    </div>
  );
}
const Icon2 = ({ name }: { name: string }) => <Icon name={name} size={17} className="text-neutral-700" />;

// ── tax and VAT ──────────────────────────────────────────────────────────────────
type TaxForm = { vat: ShopSettings["vat"]; tax: ShopSettings["tax"]; buyerInfoThreshold: number; effectiveFrom: string };
export function TaxSection() {
  const { tr, date } = useLocale();
  const f = useSectionForm<TaxForm>("tax", s => ({ vat: s.vat, tax: s.tax, buyerInfoThreshold: s.buyerInfoThreshold, effectiveFrom: "" }));
  const savedStatus = useShop(d => d.settings.vat.status);
  const { value: v, setValue: setV } = f;
  const changed = v.vat.status !== savedStatus;
  const binErr = v.vat.status === "vat" && !BIN_RE.test(v.vat.bin ?? "") ? tr("A BIN is 13 digits", "BIN ১৩ অঙ্কের") : null;
  const dateErr = changed && !v.effectiveFrom ? tr("Pick the date the new status takes effect", "নতুন অবস্থা কবে থেকে কার্যকর, তারিখ দিন") : null;
  const input = (x: TaxForm) => ({ vat: x.vat, tax: { circle: x.tax.circle, division: x.tax.division, sdRate: x.tax.sdRate, efdMode: x.tax.efdMode }, buyerInfoThreshold: x.buyerInfoThreshold, effectiveFrom: x.effectiveFrom ? new Date(x.effectiveFrom).toISOString() : undefined });
  const save = () => { if (binErr || dateErr) return; void f.save((d, x, base, c) => saveTaxTx(d, input(x), base, c), undefined, input); };
  const STATUS: Record<VatStatus, string> = { none: tr("Not registered", "নিবন্ধিত নয়"), turnover: tr("Turnover tax", "টার্নওভার কর"), vat: tr("VAT registered", "ভ্যাট নিবন্ধিত") };
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("VAT status", "ভ্যাট অবস্থা")}>
        <div className="space-y-3">
          <Select label={tr("Status", "অবস্থা")} value={v.vat.status} onChange={x => setV({ ...v, vat: { ...v.vat, status: x as VatStatus } })} options={(["none", "turnover", "vat"] as VatStatus[]).map(s => ({ value: s, label: STATUS[s] }))} />
          {changed && (
            <div className="space-y-1.5 rounded-xl border border-neutral-300 bg-neutral-50 p-3">
              <p className="text-[13px] text-neutral-800">{tr("Changing the VAT status mid-month splits your reports at the date it takes effect.", "মাসের মাঝে ভ্যাট অবস্থা বদলালে কার্যকর তারিখে রিপোর্ট ভাগ হবে।")}</p>
              <TextInput label={tr("Takes effect on", "কার্যকর তারিখ")} type="date" value={v.effectiveFrom} onChange={e => setV({ ...v, effectiveFrom: e.target.value })} error={dateErr ?? undefined} />
            </div>
          )}
          {v.vat.status === "vat" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInput label="BIN" inputMode="numeric" maxLength={13} value={v.vat.bin ?? ""} onChange={e => setV({ ...v, vat: { ...v.vat, bin: toAsciiDigits(e.target.value).replace(/\D/g, "") } })} error={binErr ?? undefined} hint={tr("13 digits", "১৩ অঙ্ক")} />
              <TextInput label={tr("VAT circle", "ভ্যাট সার্কেল")} value={v.tax.circle} onChange={e => setV({ ...v, tax: { ...v.tax, circle: e.target.value } })} />
              <TextInput label={tr("VAT division", "ভ্যাট বিভাগ")} value={v.tax.division} onChange={e => setV({ ...v, tax: { ...v.tax, division: e.target.value } })} />
            </div>
          )}
        </div>
      </Card>
      <Card title={tr("Rates and prices", "হার ও দাম")}>
        <div className="space-y-3">
          <div>
            <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Default VAT rate", "মূল ভ্যাট হার")}</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr("Default VAT rate", "মূল ভ্যাট হার")}>
              {VAT_RATES.map(r => (
                <button key={r} type="button" role="radio" aria-checked={v.vat.defaultRate === r} onClick={() => setV({ ...v, vat: { ...v.vat, defaultRate: r } })}
                  className={`h-10 min-w-[56px] rounded-xl border px-3 text-[13.5px] font-semibold ${v.vat.defaultRate === r ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}>{r}%</button>
              ))}
            </div>
          </div>
          <TextInput label={tr("Default supplementary duty (SD) %", "মূল সম্পূরক শুল্ক (SD) %")} inputMode="decimal" value={String(v.tax.sdRate)} onChange={e => setV({ ...v, tax: { ...v.tax, sdRate: Number(toAsciiDigits(e.target.value).replace(/[^\d.]/g, "")) || 0 } })} />
          <Toggle checked={v.vat.pricesIncludeVat} onChange={x => setV({ ...v, vat: { ...v.vat, pricesIncludeVat: x } })} label={tr("Prices include VAT", "দামে ভ্যাট ধরা আছে")} description={tr("Off: VAT is added on top at the till.", "বন্ধ থাকলে কাউন্টারে ভ্যাট যোগ হবে।")} />
          <MoneyInput label={tr("Ask for the buyer's name, address and BIN above", "এর বেশি হলে ক্রেতার নাম, ঠিকানা ও BIN চাই")} paisa={v.buyerInfoThreshold} onChange={x => setV({ ...v, buyerInfoThreshold: x })} hint={tr("Mushak-6.3. Check the amount with your accountant.", "মূসক-৬.৩। পরিমাণটি হিসাবরক্ষকের সাথে মিলিয়ে নিন।")} />
        </div>
      </Card>
      <Card title={tr("Fiscal device (EFD/SDC)", "ফিসক্যাল ডিভাইস (EFD/SDC)")}>
        <Select label={tr("Mode", "মোড")} value={v.tax.efdMode} onChange={x => setV({ ...v, tax: { ...v.tax, efdMode: x as TaxForm["tax"]["efdMode"] } })}
          hint={tr("There's no public NBR device API yet, so direct integration isn't available.", "এনবিআর-এর কোনো পাবলিক API নেই, তাই সরাসরি সংযোগ এখনো নেই।")}
          options={[{ value: "none", label: tr("None", "নেই") }, { value: "manual", label: tr("Record the fiscal number by hand", "ফিসক্যাল নম্বর হাতে লিখুন") }, { value: "device", label: tr("Device integration (later)", "ডিভাইস সংযোগ (পরে)") }]} />
      </Card>
      {v.tax.history.length > 1 && (
        <Card title={tr("Status history", "অবস্থার ইতিহাস")} pad={false}>
          <ul className="divide-y divide-neutral-100 text-[13px]">
            {[...v.tax.history].reverse().map((h, i) => <li key={i} className="flex justify-between gap-3 px-4 py-2.5 sm:px-5"><span className="font-medium">{STATUS[h.status]}</span><span className="text-neutral-500">{tr("from", "থেকে")} {date(h.from)} · {h.by}</span></li>)}
          </ul>
        </Card>
      )}
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={save} onDiscard={f.discard} />
    </fieldset>
  );
}

// ── payments ─────────────────────────────────────────────────────────────────────
const METHODS: { key: keyof Omit<ShopSettings["payments"], "walletNumber" | "qrImage">; en: string; bn: string }[] = [
  { key: "cash", en: "Cash", bn: "ক্যাশ" }, { key: "bkash", en: "bKash", bn: "বিকাশ" }, { key: "nagad", en: "Nagad", bn: "নগদ" }, { key: "rocket", en: "Rocket", bn: "রকেট" },
  { key: "upay", en: "Upay", bn: "উপায়" }, { key: "card", en: "Card (EDC)", bn: "কার্ড (EDC)" }, { key: "bangla_qr", en: "Bangla QR", bn: "বাংলা QR" },
];
type PayForm = { payments: ShopSettings["payments"]; pay: ShopSettings["pay"]; mdr: ShopSettings["mdr"]; newSecret: string };
export function PaymentsSection() {
  const { tr, bn } = useLocale();
  const { go } = useMerchantNav();
  const ent = useEntitlement();
  const f = useSectionForm<PayForm>("payments", s => ({ payments: s.payments, pay: s.pay, mdr: s.mdr, newSecret: "" }));
  const { value: v, setValue: setV } = f;
  const order = [...v.pay.order.filter(m => METHODS.some(x => x.key === m)), ...METHODS.map(m => m.key).filter(k => !v.pay.order.includes(k as Tender))] as Tender[];
  const move = (i: number, by: number) => { const o = [...order]; const j = i + by; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setV({ ...v, pay: { ...v.pay, order: o } }); };
  const walletErr = (k: WalletKey) => v.payments[k] && v.pay.wallets[k].number && !/^01[3-9]\d{8}$/.test(v.pay.wallets[k].number) ? tr("01XXXXXXXXX", "০১XXXXXXXXX") : undefined;
  const save = () => void f.save((d, x, base, c) => { if (!METHODS.some(m => x.payments[m.key])) fail("invalid", "Keep at least one payment method on"); return savePaymentsTx(d, { payments: x.payments, pay: x.pay, mdr: x.mdr, newSecret: x.newSecret }, base, c); },
    undefined, x => ({ payments: x.payments, pay: { order, wallets: x.pay.wallets, cardBank: x.pay.cardBank, requireTrx: x.pay.requireTrx }, mdr: x.mdr }));
  const onQr = (file?: File) => { if (!file || file.size > 300_000) return; const r = new FileReader(); r.onload = () => setV({ ...v, payments: { ...v.payments, qrImage: String(r.result) } }); r.readAsDataURL(file); };
  const gateway = ent.can("storefront.online_payment");
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Methods at the till", "কাউন্টারের পদ্ধতি")} subtitle={tr("Turn methods on, and set the order the POS shows them in.", "পদ্ধতি চালু করুন এবং POS-এ কোন ক্রমে দেখাবে ঠিক করুন।")} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {order.map((k, i) => {
            const m = METHODS.find(x => x.key === k)!;
            const on = v.payments[m.key];
            const wallet = (["bkash", "nagad", "rocket", "upay"] as string[]).includes(k) ? (k as WalletKey) : null;
            return (
              <li key={k} className="space-y-2 px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2">
                  <div className="flex flex-col">
                    <button type="button" aria-label={tr("Move up", "উপরে")} disabled={i === 0} onClick={() => move(i, -1)} className="flex h-6 w-8 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 disabled:opacity-30"><Icon name="chevronDown" size={14} className="rotate-180" /></button>
                    <button type="button" aria-label={tr("Move down", "নিচে")} disabled={i === order.length - 1} onClick={() => move(i, 1)} className="flex h-6 w-8 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 disabled:opacity-30"><Icon name="chevronDown" size={14} /></button>
                  </div>
                  <div className="min-w-0 flex-1"><Toggle checked={on} onChange={x => setV({ ...v, payments: { ...v.payments, [m.key]: x } })} label={bn ? m.bn : m.en} /></div>
                </div>
                {on && (
                  <div className="grid gap-3 pl-10 xl:grid-cols-3">
                    {wallet && <>
                      <TextInput label={tr("Merchant number", "মার্চেন্ট নম্বর")} inputMode="tel" value={v.pay.wallets[wallet].number} error={walletErr(wallet)} onChange={e => setV({ ...v, pay: { ...v.pay, wallets: { ...v.pay.wallets, [wallet]: { ...v.pay.wallets[wallet], number: toAsciiDigits(e.target.value).replace(/\D/g, "") } } } })} />
                      <Select label={tr("Account type", "অ্যাকাউন্টের ধরন")} value={v.pay.wallets[wallet].type} onChange={x => setV({ ...v, pay: { ...v.pay, wallets: { ...v.pay.wallets, [wallet]: { ...v.pay.wallets[wallet], type: x as "personal" | "merchant" } } } })} options={[{ value: "merchant", label: tr("Merchant", "মার্চেন্ট") }, { value: "personal", label: tr("Personal", "পার্সোনাল") }]} />
                    </>}
                    {k === "card" && <TextInput label={tr("EDC bank", "EDC ব্যাংক")} value={v.pay.cardBank} onChange={e => setV({ ...v, pay: { ...v.pay, cardBank: e.target.value } })} placeholder="City Bank" />}
                    {k === "bangla_qr" && (
                      <div className="flex items-center gap-3 sm:col-span-2">
                        {v.payments.qrImage ? <img src={v.payments.qrImage} alt="Bangla QR" className="h-16 w-16 rounded-lg border border-neutral-200 object-contain" /> : <span className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-neutral-300 text-[11px] text-neutral-400">QR</span>}
                        <label className="inline-flex h-10 cursor-pointer items-center rounded-xl border border-neutral-200 px-3 text-[13px] font-semibold hover:border-black">{tr("Upload QR image", "QR ছবি আপলোড")}<input type="file" accept="image/*" className="sr-only" onChange={e => onQr(e.target.files?.[0])} /></label>
                      </div>
                    )}
                    {k !== "cash" && (
                      <TextInput label={tr("Fee (MDR) %", "ফি (MDR) %")} inputMode="decimal" value={String(v.mdr[k] ?? 0)} hint={tr("For net revenue reports", "নিট আয়ের রিপোর্টে")} onChange={e => setV({ ...v, mdr: { ...v.mdr, [k]: Number(toAsciiDigits(e.target.value).replace(/[^\d.]/g, "")) || 0 } })} />
                    )}
                    {k !== "cash" && k !== "bangla_qr" && !shopConnected /* always asked for */ && (
                      <label className="flex items-center gap-2 self-end pb-2 text-[13px]"><input type="checkbox" className="h-5 w-5 accent-black" checked={!!v.pay.requireTrx[k]} onChange={e => setV({ ...v, pay: { ...v.pay, requireTrx: { ...v.pay.requireTrx, [k]: e.target.checked } } })} />{tr("Require transaction ID", "ট্রানজেকশন আইডি লাগবে")}</label>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      {shopConnected && <Card title={tr("Online payment (SSLCommerz)", "অনলাইন পেমেন্ট (SSLCommerz)")} subtitle={tr("For orders on your website. Its keys are with the online store's settings.", "ওয়েবসাইটের অর্ডারের জন্য। এর কী অনলাইন স্টোরের সেটিংসে আছে।")}>
        <Button size="sm" variant="secondary" onClick={() => go("online-store/settings")}>{tr("Open online store settings", "অনলাইন স্টোরের সেটিংস খুলুন")}</Button>
      </Card>}
      {!shopConnected && <Card title={tr("Online payment gateway (SSLCommerz)", "অনলাইন পেমেন্ট গেটওয়ে (SSLCommerz)")} subtitle={tr("Demo: no real payments are taken.", "ডেমো: আসল পেমেন্ট নেওয়া হয় না।")}>
        {!gateway ? <PlanNote>{tr("Online payment needs a higher plan", "অনলাইন পেমেন্টের জন্য বড় প্ল্যান লাগবে")}</PlanNote> : (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label={tr("Store ID", "স্টোর আইডি")} value={v.pay.gateway.storeId} onChange={e => setV({ ...v, pay: { ...v.pay, gateway: { ...v.pay.gateway, storeId: e.target.value.trim() } } })} />
            <Select label={tr("Mode", "মোড")} value={v.pay.gateway.mode} onChange={x => setV({ ...v, pay: { ...v.pay, gateway: { ...v.pay.gateway, mode: x as "sandbox" | "live" } } })} options={[{ value: "sandbox", label: "Sandbox" }, { value: "live", label: "Live" }]} />
            <div className="sm:col-span-2">
              <TextInput label={tr("Store password", "স্টোর পাসওয়ার্ড")} type="password" autoComplete="new-password" value={v.newSecret} onChange={e => setV({ ...v, newSecret: e.target.value })}
                placeholder={v.pay.gateway.secretSet ? `•••• •••• ${v.pay.gateway.secretLast4}` : tr("Not set", "দেওয়া নেই")}
                hint={tr("Write-only: once saved it's never shown again. Leave empty to keep the current one.", "শুধু লেখা যায়: সেভের পর আর দেখানো হয় না। বর্তমানটি রাখতে খালি রাখুন।")} />
            </div>
          </div>
        )}
      </Card>}
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={save} onDiscard={f.discard} />
    </fieldset>
  );
}
