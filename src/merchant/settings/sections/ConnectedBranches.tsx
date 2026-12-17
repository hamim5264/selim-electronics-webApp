// Branches, registers and tills of a connected shop.
import { useCallback, useEffect, useState } from "react";
import type { DeviceCreated, DeviceView } from "@devengine/contracts/access";
import type { RegisterView } from "@devengine/contracts/cash";
import type { BranchView } from "@devengine/contracts/staff";
import { forgetTill, saveTill, tillOf } from "../../../api/till";
import { errorText } from "../../../data/shop/actions";
import { reloadContext, shopApi } from "../../../data/shop/connected";
import { postOnce } from "../../../data/shop/once";
import { useShopTenant } from "../../../data/shop/store";
import { archiveRegister, saveRegister } from "../../../data/shop/tillActions";
import { useEntitlement } from "../../../entitlements";
import { useLocale } from "../../../i18n";
import { toAsciiDigits } from "../../../i18n/format";
import Button, { IconButton } from "../../../ui/Button";
import { useConfirm } from "../../../ui/Confirm";
import { StatusBadge } from "../../../ui/Display";
import { Select, TextInput } from "../../../ui/Form";
import Icon from "../../../ui/Icon";
import { Dialog } from "../../../ui/Sheet";
import { Skeleton } from "../../../ui/States";
import { useToast } from "../../../ui/Toast";
import { useCan } from "../../access";
import { Card, PlanNote } from "../../kit";

type Edit = { id?: string; name: string; branchId: string; key: string };
type BranchEdit = { id?: string; nameEn: string; nameBn: string; kind: BranchView["kind"]; address: string; district: string; phone: string };
const NEW_BRANCH: BranchEdit = { nameEn: "", nameBn: "", kind: "store", address: "", district: "", phone: "" };

export default function ConnectedBranches() {
  const { tr, bn, num, date } = useLocale();
  const t = useShopTenant();
  const ent = useEntitlement();
  const toast = useToast();
  const confirm = useConfirm();
  const writable = useCan()("settings.manage", { write: true });
  const [branches, setBranches] = useState<BranchView[] | null>(null);
  const [branch, setBranch] = useState<BranchEdit | null>(null);
  const [registers, setRegisters] = useState<RegisterView[] | null>(null);
  const [devices, setDevices] = useState<DeviceView[] | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Edit | null>(null);
  const [till, setTill] = useState<{ name: string; branchId: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const here = tillOf(t.slug);
  const branchName = (id: string | null) => { const b = branches?.find(x => x.id === id) ?? t.branches.find(x => x.id === id); return b ? (bn ? b.nameBn || b.nameEn : b.nameEn) : ""; };
  const open = branches?.filter(b => !b.archivedAt) ?? [];
  const closed = branches?.filter(b => b.archivedAt) ?? [];
  const stores = (branches ? open : t.branches).map(b => ({ value: b.id, label: branchName(b.id) }));

  const load = useCallback(async () => {
    try {
      const [b, r, d] = await Promise.all([shopApi<BranchView[]>(t, "GET", "/branches"), shopApi<RegisterView[]>(t, "GET", "/registers"), writable ? shopApi<DeviceView[]>(t, "GET", "/devices") : Promise.resolve([])]);
      setBranches(b);
      setRegisters(r);
      setDevices(d);
      setError("");
    } catch (e) { setError(errorText(e)); }
    // the tenant object changes with every context reload; the shop doesn't
  }, [t.slug, writable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast(done); await load(); return true; } catch (e) { toast(errorText(e), "error"); return false; } finally { setBusy(false); }
  };

  const live = registers?.filter(r => !r.archivedAt) ?? [];
  const gone = registers?.filter(r => r.archivedAt) ?? [];
  const max = ent.effective.limits["limit.registers"];
  const canAdd = max === -1 || live.length < max;
  const maxBranches = ent.effective.limits["limit.branches"];
  const mayAddBranch = (maxBranches === -1 || open.length < maxBranches) && (open.length === 0 || ent.can("branches.multi"));
  const saveBranch = async () => {
    if (!branch) return;
    const { id, ...b } = branch, body = { ...b, nameEn: b.nameEn.trim(), nameBn: b.nameBn.trim(), phone: toAsciiDigits(b.phone).trim() };
    const ok = await run(async () => {
      if (id) await shopApi<BranchView>(t, "PUT", `/branches/${id}`, body);
      else await postOnce<BranchView>(t, "/branches", body);
      reloadContext();
    }, tr("Branch saved", "শাখা সেভ হয়েছে"));
    if (ok) setBranch(null);
  };
  const closeBranch = async (b: BranchView) => {
    if (!(await confirm({ title: tr("Close {n}?", "{n} বন্ধ করবেন?", { n: branchName(b.id) }), body: tr("It needs to be empty: no stock, no open register, order, transfer or purchase. Its registers close with it. Its sales and history stay, and you can open it again.", "এটি খালি হতে হবে: স্টক, খোলা কাউন্টার, অর্ডার, ট্রান্সফার বা ক্রয় থাকা যাবে না। এর কাউন্টারও বন্ধ হবে। বিক্রি ও ইতিহাস থাকবে, পরে আবার খোলা যাবে।"), confirmLabel: tr("Close branch", "শাখা বন্ধ"), tone: "danger" }))) return;
    await run(async () => { await shopApi(t, "POST", `/branches/${b.id}/archive`, {}); reloadContext(); }, tr("Branch closed", "শাখা বন্ধ হয়েছে"));
  };
  const reopenBranch = (b: BranchView) => run(async () => { await shopApi(t, "POST", `/branches/${b.id}/restore`, {}); reloadContext(); }, tr("Branch is open again. Bring its registers back below.", "শাখা আবার খোলা। নিচে এর কাউন্টার ফিরিয়ে আনুন।"));
  const removeRegister = async (r: RegisterView) => {
    if (!(await confirm({ title: tr("Remove {n}?", "{n} সরাবেন?", { n: r.name }), body: tr("Its sales and cash history stay. You can bring it back later.", "এর বিক্রি ও ক্যাশের ইতিহাস থাকবে। পরে ফিরিয়ে আনা যাবে।"), confirmLabel: tr("Remove", "সরান"), tone: "danger" }))) return;
    await run(() => archiveRegister(t, r.id, true), tr("Register removed", "কাউন্টার সরানো হয়েছে"));
  };
  const register = async () => {
    if (!till) return;
    const ok = await run(async () => {
      const made = await shopApi<DeviceCreated>(t, "POST", "/devices", { name: till.name.trim(), branchId: till.branchId || undefined }, { "idempotency-key": till.key });
      saveTill(t.slug, { deviceId: made.device.id, name: made.device.name, token: made.deviceToken });
    }, tr("This browser is a till now. Use Lock till to switch people.", "এই ব্রাউজার এখন একটি টিল। মানুষ বদলাতে টিল লক ব্যবহার করুন।"));
    if (ok) setTill(null);
  };
  const revoke = async (d: DeviceView) => {
    if (!(await confirm({ title: tr("Remove the till {n}?", "{n} টিল সরাবেন?", { n: d.name }), body: tr("Nobody can sign in with a PIN on it any more. Sales waiting on it stay there until somebody signs in with a password.", "এতে আর কেউ পিন দিয়ে ঢুকতে পারবে না। জমা বিক্রি পাসওয়ার্ড দিয়ে ঢোকা পর্যন্ত সেখানেই থাকবে।"), confirmLabel: tr("Remove", "সরান"), tone: "danger" }))) return;
    if (await run(() => shopApi(t, "POST", `/devices/${d.id}/revoke`, {}), tr("Till removed", "টিল সরানো হয়েছে")) && here?.deviceId === d.id) forgetTill(t.slug);
  };

  if (error && !registers) return <Card><div className="space-y-3 py-4 text-center"><p className="text-[13.5px] text-red-600">{error}</p><Button variant="secondary" onClick={() => void load()}>{tr("Try again", "আবার চেষ্টা")}</Button></div></Card>;
  return (
    <div className="space-y-4">
      <Card title={tr("Branches", "শাখা")} subtitle={maxBranches === -1 ? tr("Unlimited on your plan", "আপনার প্ল্যানে সীমাহীন") : tr("{n} of {m} on your plan", "প্ল্যানে {m}টির মধ্যে {n}টি", { n: num(open.length), m: num(maxBranches) })} pad={false}
        actions={writable && branches && (mayAddBranch ? <Button size="sm" icon="plus" onClick={() => setBranch(NEW_BRANCH)}>{tr("Add branch", "শাখা যোগ")}</Button> : <PlanNote>{ent.can("branches.multi") ? tr("Branch limit reached", "শাখার সীমা শেষ") : tr("More branches need a higher plan", "আরও শাখার জন্য বড় প্ল্যান লাগবে")}</PlanNote>)}>
        {!branches ? <div className="p-4"><Skeleton className="h-12 w-full" /></div> : <ul className="divide-y divide-neutral-100">
          {open.map(b => (
            <li key={b.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100"><Icon name={b.kind === "warehouse" ? "package" : "store"} size={17} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">{branchName(b.id)}{b.kind === "warehouse" && <StatusBadge dot={false}>{tr("Warehouse", "গুদাম")}</StatusBadge>}</div>
                <div className="truncate text-[12.5px] text-neutral-500">{[b.address, b.district, b.phone.replace("+880", "0")].filter(Boolean).map(x => `${x} · `).join("")}{(n => tr(n === 1 ? "{n} register" : "{n} registers", "{n}টি কাউন্টার", { n: num(n) }))(live.filter(r => r.branchId === b.id).length)}</div>
              </div>
              {writable && <><IconButton icon="sliders" label={tr("Edit", "এডিট")} onClick={() => setBranch({ id: b.id, nameEn: b.nameEn, nameBn: b.nameBn ?? "", kind: b.kind, address: b.address, district: b.district, phone: b.phone.replace("+880", "0") })} />
                {open.length > 1 && <IconButton icon="trash" label={tr("Close", "বন্ধ")} disabled={busy} onClick={() => void closeBranch(b)} />}</>}
            </li>
          ))}
          {closed.map(b => (
            <li key={b.id} className="flex items-center gap-3 px-4 py-3 text-neutral-500 sm:px-5">
              <div className="min-w-0 flex-1 text-[14px] font-semibold">{branchName(b.id)} <StatusBadge>{tr("Closed", "বন্ধ")}</StatusBadge></div>
              {writable && mayAddBranch && <Button size="sm" variant="ghost" loading={busy} onClick={() => void reopenBranch(b)}>{tr("Open again", "আবার খুলুন")}</Button>}
            </li>
          ))}
        </ul>}
      </Card>

      <Card title={tr("Registers", "কাউন্টার")} subtitle={max === -1 ? tr("Unlimited on your plan", "আপনার প্ল্যানে সীমাহীন") : tr("{n} of {m} on your plan", "প্ল্যানে {m}টির মধ্যে {n}টি", { n: num(live.length), m: num(max) })} pad={false}
        actions={writable && registers && (canAdd ? <Button size="sm" icon="plus" onClick={() => setEdit({ name: "", branchId: stores[0]?.value ?? "", key: crypto.randomUUID() })}>{tr("Add register", "কাউন্টার যোগ")}</Button> : <PlanNote>{tr("Register limit reached", "কাউন্টারের সীমা শেষ")}</PlanNote>)}>
        {!registers ? <div className="p-4"><Skeleton className="h-12 w-full" /></div> : (
          <ul className="divide-y divide-neutral-100">
            {live.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No registers yet. Selling needs one.", "এখনো কাউন্টার নেই। বিক্রির জন্য একটি লাগবে।")}</li>}
            {live.map(r => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">{r.name}</div><div className="truncate text-[12.5px] text-neutral-500">{branchName(r.branchId)} · {tr("offline receipts start with R{n}", "অফলাইন রসিদ R{n} দিয়ে শুরু", { n: r.no })}</div></div>
                {writable && <><IconButton icon="sliders" label={tr("Edit", "এডিট")} onClick={() => setEdit({ id: r.id, name: r.name, branchId: r.branchId, key: "" })} /><IconButton icon="trash" label={tr("Remove", "সরান")} disabled={busy} onClick={() => void removeRegister(r)} /></>}
              </li>
            ))}
            {gone.map(r => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3 text-neutral-500 sm:px-5">
                <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">{r.name} <StatusBadge>{tr("Removed", "সরানো")}</StatusBadge></div><div className="truncate text-[12.5px]">{branchName(r.branchId)}</div></div>
                {writable && canAdd && open.some(b => b.id === r.branchId) && <Button size="sm" variant="ghost" loading={busy} onClick={() => void run(() => archiveRegister(t, r.id, false), tr("Register is back", "কাউন্টার ফিরেছে"))}>{tr("Bring back", "ফিরিয়ে আনুন")}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {writable && (
        <Card title={tr("Tills with a PIN", "পিন দিয়ে চলা টিল")} subtitle={tr("On a registered browser staff take turns with their PIN, without passwords.", "নিবন্ধিত ব্রাউজারে কর্মীরা পাসওয়ার্ড ছাড়া পিন দিয়ে পালা বদলান।")} pad={false}
          actions={!here && <Button size="sm" variant="secondary" icon="plus" onClick={() => setTill({ name: "", branchId: stores[0]?.value ?? "", key: crypto.randomUUID() })}>{tr("Register this browser", "এই ব্রাউজার নিবন্ধন")}</Button>}>
          {!devices ? <div className="p-4"><Skeleton className="h-12 w-full" /></div> : (
            <ul className="divide-y divide-neutral-100">
              {devices.filter(d => !d.revokedAt).length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No tills registered.", "কোনো টিল নিবন্ধিত নেই।")}</li>}
              {devices.filter(d => !d.revokedAt).map(d => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">{d.name}{here?.deviceId === d.id && <StatusBadge tone="success">{tr("This browser", "এই ব্রাউজার")}</StatusBadge>}</div>
                    <div className="truncate text-[12.5px] text-neutral-500">{[branchName(d.branchId), d.lastSeenAt ? tr("last used {d}", "শেষ ব্যবহার {d}", { d: date(d.lastSeenAt, true) }) : tr("not used yet", "এখনো ব্যবহার হয়নি")].filter(Boolean).join(" · ")}</div>
                  </div>
                  <IconButton icon="trash" label={tr("Remove", "সরান")} disabled={busy} onClick={() => void revoke(d)} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {branch && (
        <Dialog open onClose={() => setBranch(null)} title={branch.id ? tr("Edit branch", "শাখা এডিট") : tr("New branch", "নতুন শাখা")}
          footer={<><Button variant="secondary" onClick={() => setBranch(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!branch.nameEn.trim()} onClick={() => void saveBranch()}>{tr("Save", "সেভ")}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput data-autofocus label={tr("Name (English)", "নাম (ইংরেজি)")} maxLength={120} value={branch.nameEn} onChange={e => setBranch({ ...branch, nameEn: e.target.value })} placeholder="Uttara branch" />
            <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} maxLength={120} value={branch.nameBn} onChange={e => setBranch({ ...branch, nameBn: e.target.value })} placeholder="উত্তরা শাখা" />
            <Select label={tr("Type", "ধরন")} value={branch.kind} onChange={x => setBranch({ ...branch, kind: x as BranchView["kind"] })} options={[{ value: "store", label: tr("Shop", "দোকান") }, { value: "warehouse", label: tr("Warehouse", "গুদাম") }]} />
            <TextInput label={tr("Phone", "ফোন")} inputMode="tel" maxLength={20} value={branch.phone} onChange={e => setBranch({ ...branch, phone: e.target.value })} placeholder="01XXXXXXXXX" />
            <TextInput label={tr("Address", "ঠিকানা")} maxLength={300} value={branch.address} onChange={e => setBranch({ ...branch, address: e.target.value })} />
            <TextInput label={tr("District", "জেলা")} maxLength={60} value={branch.district} onChange={e => setBranch({ ...branch, district: e.target.value })} />
          </div>
        </Dialog>
      )}
      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={edit.id ? tr("Edit register", "কাউন্টার এডিট") : tr("New register", "নতুন কাউন্টার")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!edit.name.trim() || !edit.branchId} onClick={async () => { if (await run(() => saveRegister(t, { id: edit.id, name: edit.name.trim(), branchId: edit.branchId }, edit.key), tr("Register saved", "কাউন্টার সেভ হয়েছে"))) setEdit(null); }}>{tr("Save", "সেভ")}</Button></>}>
          <div className="space-y-3">
            <TextInput data-autofocus label={tr("Name", "নাম")} maxLength={60} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder={tr("Counter 2", "কাউন্টার ২")} />
            <Select label={tr("Branch", "শাখা")} value={edit.branchId} onChange={x => setEdit({ ...edit, branchId: x })} options={stores} />
          </div>
        </Dialog>
      )}
      {till && (
        <Dialog open onClose={() => setTill(null)} title={tr("Register this browser as a till", "এই ব্রাউজার টিল হিসেবে নিবন্ধন")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setTill(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={till.name.trim().length < 2} onClick={() => void register()}>{tr("Register", "নিবন্ধন")}</Button></>}>
          <div className="space-y-3">
            <p className="text-[13px] text-neutral-600">{tr("Do this only on a computer that stays in the shop. Each person first sets a PIN in their menu, top right.", "শুধু দোকানে থাকা কম্পিউটারে করুন। আগে প্রত্যেকে উপরে ডানের মেনু থেকে নিজের পিন দেবেন।")}</p>
            <TextInput data-autofocus label={tr("Name", "নাম")} maxLength={60} value={till.name} onChange={e => setTill({ ...till, name: e.target.value })} placeholder={tr("Front counter", "সামনের কাউন্টার")} />
            <Select label={tr("Branch", "শাখা")} value={till.branchId} onChange={x => setTill({ ...till, branchId: x })} options={stores} />
          </div>
        </Dialog>
      )}
    </div>
  );
}
