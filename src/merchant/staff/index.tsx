// Staff and roles (docs/phase-G §3, §5.1): members, invites, PIN reset, activity log; the role permission matrix.
import { useMemo, useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { useShop } from "../../data/shop/store";
import { ALL_PERMISSIONS, PERM_MODULES, acceptInviteTx, deleteRoleTx, inviteMemberTx, roleOf, saveRoleTx, setMemberStatusTx, setPinTx, updateMemberTx } from "../../data/shop/team";
import type { Member, Role } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet, { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { useActor, useCan } from "../access";
import { Card, Page, PlanNote, SearchBox, Tabs, useMerchantNav, useWritable } from "../kit";
import { NoAccess } from "../settings";
import { AttendanceTab, LeaveTab, PayrollTab, ProfileSheet, RulesTab } from "./hr";

type StaffTab = "members" | "roles" | "attendance" | "leave" | "payroll" | "rules";
const HR_TABS: StaffTab[] = ["attendance", "leave", "payroll", "rules"];

export default function StaffModule({ sub }: { sub: string[] }) {
  const can = useCan();
  if (!can("staff.view")) return <NoAccess />;
  if (sub[0] === "roles" && sub[1]) return <RoleEditor key={sub[1]} id={sub[1]} />;
  const tab = (["roles", ...HR_TABS] as StaffTab[]).includes(sub[0] as StaffTab) ? (sub[0] as StaffTab) : "members";
  if (HR_TABS.includes(tab) && !can("hr.view")) return <NoAccess />;
  return <StaffHome tab={tab} sub={sub} />;
}

const STATUS_TONE = { active: "success", invited: "brand", deactivated: "neutral" } as const;

function StaffHome({ tab, sub }: { tab: StaffTab; sub: string[] }) {
  const { tr, bn, date } = useLocale();
  const { go } = useMerchantNav();
  const ent = useEntitlement();
  const can = useCan();
  const manage = useWritable() && can("staff.manage", { write: true });
  const members = useShop(d => d.members);
  const roles = useShop(d => d.roles);
  const pendingLeave = useShop(d => d.hr.leaves.filter(l => l.status === "pending").length);
  const [q, setQ] = useState("");
  const [inviting, setInviting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const limit = ent.limit("limit.staff");
  const seats = members.filter(m => m.status !== "deactivated").length;
  const full = !limit.unlimited && seats >= limit.max;
  const rows = members.filter(m => !q || `${m.name} ${m.phone}`.toLowerCase().includes(q.toLowerCase()));
  const branchNames = (m: Member) => (m.owner || !m.branchIds.length ? tr("All branches", "সব শাখা") : m.branchIds.map(id => { const b = ent.tenant.branches.find(x => x.id === id); return b ? (bn ? b.nameBn : b.nameEn) : id; }).join(", "));
  const roleName = (m: Member) => { const r = roleOf({ roles }, m); return r ? (bn ? r.nameBn : r.name) : m.roleId; };
  return (
    <Page title={tr("Staff", "স্টাফ")} subtitle={limit.unlimited ? tr(`${seats} people`, `${seats} জন`) : tr(`${seats} of ${limit.max} on your plan`, `প্ল্যানে ${limit.max} জনের মধ্যে ${seats} জন`)}
      actions={manage && tab === "members" && (full ? <PlanNote>{tr("Staff limit reached: upgrade or deactivate someone", "স্টাফের সীমা শেষ: আপগ্রেড বা কাউকে নিষ্ক্রিয় করুন")}</PlanNote> : <Button icon="userPlus" onClick={() => setInviting(true)}>{tr("Invite", "আমন্ত্রণ")}</Button>)}
      tabs={<Tabs value={tab} onChange={v => go(v === "members" ? "staff" : `staff/${v}`)} tabs={[
        { value: "members", label: tr("Members", "সদস্য"), count: members.length }, { value: "roles", label: tr("Roles", "রোল"), count: roles.length },
        ...(can("hr.view") ? [
          { value: "attendance" as const, label: tr("Attendance", "হাজিরা") },
          { value: "leave" as const, label: tr("Leave", "ছুটি"), count: pendingLeave || undefined },
          { value: "payroll" as const, label: tr("Payroll", "বেতন") },
          { value: "rules" as const, label: tr("Work rules", "কাজের নিয়ম") },
        ] : []),
      ]} />}>
      {tab === "attendance" ? <AttendanceTab /> : tab === "leave" ? <LeaveTab /> : tab === "payroll" ? <PayrollTab sub={sub} /> : tab === "rules" ? <RulesTab /> : tab === "members" ? (
        <>
          <div className="flex flex-wrap gap-2"><SearchBox value={q} onChange={setQ} placeholder={tr("Search name or phone", "নাম বা ফোন খুঁজুন")} /></div>
          <DataView rows={rows} rowKey={m => m.id} onRowClick={m => setOpen(m.id)}
            empty={<EmptyState icon="employees" title={tr("No one found", "কাউকে পাওয়া যায়নি")} />}
            columns={[
              { key: "n", header: tr("Name", "নাম"), render: m => <span className="flex items-center gap-3"><Avatar name={m.name} size={32} /><span><b className="block text-[13.5px]">{m.name}</b><span className="text-[12px] text-neutral-500">{m.phone.replace("+880", "0")}</span></span></span> },
              { key: "r", header: tr("Role", "রোল"), render: m => roleName(m) },
              { key: "b", header: tr("Branches", "শাখা"), render: m => <span className="text-neutral-600">{branchNames(m)}</span>, hideMd: true },
              { key: "s", header: tr("Status", "অবস্থা"), render: m => <StatusBadge tone={STATUS_TONE[m.status]}>{m.status === "active" ? tr("Active", "সক্রিয়") : m.status === "invited" ? tr("Invited", "আমন্ত্রিত") : tr("Deactivated", "নিষ্ক্রিয়")}</StatusBadge> },
              { key: "l", header: tr("Last active", "সর্বশেষ সক্রিয়"), render: m => <span className="text-neutral-500">{m.lastActiveAt ? date(m.lastActiveAt) : "—"}</span>, hideMd: true },
            ]}
            renderCard={m => (
              <div className="flex items-center gap-3">
                <Avatar name={m.name} size={40} />
                <div className="min-w-0 flex-1"><b className="block truncate text-[14px]">{m.name}</b><span className="text-[12.5px] text-neutral-500">{roleName(m)} · {m.phone.replace("+880", "0")}</span></div>
                <StatusBadge tone={STATUS_TONE[m.status]}>{m.status === "active" ? tr("Active", "সক্রিয়") : m.status === "invited" ? tr("Invited", "আমন্ত্রিত") : tr("Off", "বন্ধ")}</StatusBadge>
              </div>
            )} />
        </>
      ) : <RolesList />}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
      {open && <MemberSheet id={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

function BranchPick({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { tr, bn } = useLocale();
  const { tenant } = useEntitlement();
  if (tenant.branches.length < 2) return null;
  return (
    <fieldset>
      <legend className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{tr("Branches they can work in", "যে শাখায় কাজ করবে")}</legend>
      <div className="flex flex-wrap gap-2">
        <label className={`flex h-10 cursor-pointer items-center rounded-xl border px-3 text-[13px] font-medium ${value.length === 0 ? "border-black bg-black text-white" : "border-neutral-200"}`}><input type="checkbox" className="sr-only" checked={value.length === 0} onChange={() => onChange([])} />{tr("All", "সব")}</label>
        {tenant.branches.map(b => (
          <label key={b.id} className={`flex h-10 cursor-pointer items-center rounded-xl border px-3 text-[13px] font-medium ${value.includes(b.id) ? "border-black bg-black text-white" : "border-neutral-200"}`}>
            <input type="checkbox" className="sr-only" checked={value.includes(b.id)} onChange={e => onChange(e.target.checked ? [...value, b.id] : value.filter(x => x !== b.id))} />{bn ? b.nameBn : b.nameEn}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function InviteSheet({ onClose }: { onClose: () => void }) {
  const { tr, bn } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const ent = useEntitlement();
  const roles = useShop(d => d.roles.filter(r => r.id !== "role_owner"));
  const [v, setV] = useState({ name: "", phone: "", email: "", roleId: "role_cashier", branchIds: [] as string[] });
  const limit = ent.limit("limit.staff");
  const send = () => {
    try {
      run((d, c) => inviteMemberTx(d, v, c, { maxStaff: limit.unlimited ? -1 : limit.max }));
      toast(tr("Invite sent by SMS (demo). They set their PIN from the link.", "এসএমএসে আমন্ত্রণ পাঠানো হয়েছে (ডেমো)। লিংক থেকে পিন সেট করবে।"));
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Sheet open onClose={onClose} title={tr("Invite staff", "স্টাফ আমন্ত্রণ")} footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={send}>{tr("Send invite", "আমন্ত্রণ পাঠান")}</Button></>}>
      <div className="space-y-3">
        <TextInput label={tr("Name", "নাম")} value={v.name} onChange={e => setV({ ...v, name: e.target.value })} />
        <TextInput label={tr("Mobile number", "মোবাইল নম্বর")} inputMode="tel" placeholder="01XXXXXXXXX" value={v.phone} onChange={e => setV({ ...v, phone: toAsciiDigits(e.target.value) })} />
        <TextInput label={tr("Email (optional)", "ইমেইল (ঐচ্ছিক)")} type="email" value={v.email} onChange={e => setV({ ...v, email: e.target.value })} />
        <Select label={tr("Role", "রোল")} value={v.roleId} onChange={x => setV({ ...v, roleId: x })} options={roles.map(r => ({ value: r.id, label: bn ? r.nameBn : r.name }))} />
        <BranchPick value={v.branchIds} onChange={b => setV({ ...v, branchIds: b })} />
      </div>
    </Sheet>
  );
}

function MemberSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { tr, bn, date } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const ent = useEntitlement();
  const can = useCan();
  const { member: me } = useActor();
  const manage = useWritable() && can("staff.manage", { write: true });
  const m = useShop(d => d.members.find(x => x.id === id));
  const roles = useShop(d => d.roles);
  const log = useShop(d => d.audit);
  const [pin, setPin] = useState<string | null>(null);
  const [salary, setSalary] = useState(false);
  const payroll = ent.can("hr.payroll") && can("hr.payroll.manage", { write: true });
  const [form, setForm] = useState(() => ({ roleId: m?.roleId ?? "", branchIds: m?.branchIds ?? [] }));
  if (!m) return null;
  const limit = ent.limit("limit.staff");
  const opts = { maxStaff: limit.unlimited ? -1 : limit.max };
  const act = (fn: () => void, msg: string) => { try { fn(); toast(msg); } catch (e) { toast(errorText(e), "error"); } };
  const changed = form.roleId !== m.roleId || JSON.stringify(form.branchIds) !== JSON.stringify(m.branchIds);
  const activity = log.filter(a => a.by === m.name).slice(0, 25);
  return (
    <Sheet open onClose={onClose} title={m.name} width={460}
      footer={manage && changed ? <><Button variant="secondary" onClick={() => setForm({ roleId: m.roleId, branchIds: m.branchIds })}>{tr("Discard", "বাতিল")}</Button><Button onClick={() => act(() => run((d, c) => updateMemberTx(d, m.id, form, c)), tr("Saved", "সেভ হয়েছে"))}>{tr("Save", "সেভ")}</Button></> : undefined}>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Avatar name={m.name} size={48} />
          <div className="min-w-0"><div className="text-[13.5px] text-neutral-600">{m.phone.replace("+880", "0")}{m.email ? ` · ${m.email}` : ""}</div>
            <StatusBadge tone={STATUS_TONE[m.status]}>{m.status === "active" ? tr("Active", "সক্রিয়") : m.status === "invited" ? tr("Invite pending", "আমন্ত্রণ বাকি") : tr("Deactivated", "নিষ্ক্রিয়")}</StatusBadge>{m.owner && <> <StatusBadge tone="dark" dot={false}>{tr("Owner", "মালিক")}</StatusBadge></>}</div>
        </div>
        <fieldset disabled={!manage || m.owner} className="space-y-3">
          <Select label={tr("Role", "রোল")} value={form.roleId} onChange={x => setForm({ ...form, roleId: x })} options={roles.filter(r => m.owner || r.id !== "role_owner").map(r => ({ value: r.id, label: bn ? r.nameBn : r.name }))} />
          {!m.owner && <BranchPick value={form.branchIds} onChange={b => setForm({ ...form, branchIds: b })} />}
        </fieldset>
        {manage && (
          <div className="flex flex-wrap gap-2">
            {m.status === "invited" && <Button variant="secondary" icon="send" onClick={() => toast(tr("Invite sent again (demo)", "আবার আমন্ত্রণ পাঠানো হয়েছে (ডেমো)"))}>{tr("Resend invite", "আবার পাঠান")}</Button>}
            {m.status === "invited" && <Button variant="secondary" icon="checkCircle" onClick={() => setPin("")}>{tr("Accept invite (demo)", "আমন্ত্রণ গ্রহণ (ডেমো)")}</Button>}
            {m.status === "active" && <Button variant="secondary" icon="lock" onClick={() => setPin("")}>{tr("Reset PIN", "পিন রিসেট")}</Button>}
            {payroll && !m.owner && m.status === "active" && <Button variant="secondary" icon="banknote" onClick={() => setSalary(true)}>{tr("Salary", "বেতন")}</Button>}
            {!m.owner && m.id !== me.id && (m.status === "deactivated"
              ? <Button variant="secondary" icon="undo" onClick={() => act(() => run((d, c) => setMemberStatusTx(d, m.id, "active", c, opts)), tr("Reactivated", "আবার সক্রিয়"))}>{tr("Reactivate", "আবার সক্রিয়")}</Button>
              : <Button variant="ghost" icon="pause" onClick={async () => { if (await confirm({ title: tr(`Deactivate ${m.name}?`, `${m.name}-কে নিষ্ক্রিয় করবেন?`), body: tr("They can't sign in or approve anything. Their past work stays in the records.", "সাইন ইন বা অনুমোদন করতে পারবে না। আগের কাজ রেকর্ডে থাকবে।"), confirmLabel: tr("Deactivate", "নিষ্ক্রিয়"), tone: "danger" })) act(() => run((d, c) => setMemberStatusTx(d, m.id, "deactivated", c, opts)), tr("Deactivated", "নিষ্ক্রিয় করা হয়েছে")); }}>{tr("Deactivate", "নিষ্ক্রিয়")}</Button>)}
          </div>
        )}
        <section>
          <h3 className="mb-2 text-[13px] font-bold">{tr("Activity", "কার্যক্রম")}</h3>
          {!ent.can("staff.activity_log") ? <UpgradeCard feature="staff.activity_log" compact /> : activity.length === 0 ? <p className="text-[13px] text-neutral-500">{tr("Nothing recorded yet.", "এখনো কিছু রেকর্ড নেই।")}</p> : (
            <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-[13px]">
              {activity.map(a => <li key={a.id} className="px-3 py-2"><div className="flex justify-between gap-2"><b className="font-medium">{a.action.replace(/[._]/g, " ")}</b><span className="shrink-0 text-neutral-500">{date(a.at, true)}</span></div><div className="truncate text-neutral-600">{a.target}{a.detail ? ` · ${a.detail}` : ""}</div></li>)}
            </ul>
          )}
        </section>
      </div>
      {salary && <ProfileSheet memberId={m.id} onClose={() => setSalary(false)} />}
      {pin !== null && (
        <Dialog open onClose={() => setPin(null)} title={m.status === "invited" ? tr("Set their PIN", "পিন সেট করুন") : tr("New PIN", "নতুন পিন")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setPin(null)}>{tr("Cancel", "বাতিল")}</Button><Button disabled={pin.length < 4} onClick={() => act(() => { run((d, c) => (m.status === "invited" ? acceptInviteTx(d, m.id, pin, c) : setPinTx(d, m.id, pin, c))); setPin(null); }, m.status === "invited" ? tr("They're on the team", "দলে যোগ দিয়েছে") : tr("PIN changed", "পিন বদলেছে"))}>{tr("Save PIN", "পিন সেভ")}</Button></>}>
          <TextInput label={tr("4 to 6 digits", "৪ থেকে ৬ অঙ্ক")} type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" value={pin} onChange={e => setPin(toAsciiDigits(e.target.value).replace(/\D/g, ""))} hint={tr("Not 1234 or 1111. Each person's PIN is different.", "১২৩৪ বা ১১১১ নয়। সবার পিন আলাদা।")} />
        </Dialog>
      )}
    </Sheet>
  );
}

function RolesList() {
  const { tr, bn } = useLocale();
  const { go } = useMerchantNav();
  const ent = useEntitlement();
  const can = useCan();
  const run = useShopRun();
  const toast = useToast();
  const roles = useShop(d => d.roles);
  const members = useShop(d => d.members);
  const manage = useWritable() && can("staff.manage", { write: true });
  const custom = ent.can("staff.roles_custom");
  const duplicate = (r: Role) => {
    try {
      const { id } = run((d, c) => saveRoleTx(d, { name: tr(`${r.name} copy`, `${r.nameBn} কপি`), nameBn: `${r.nameBn} কপি`, permissions: r.permissions, discountLimitPct: r.discountLimitPct }, c));
      go(`staff/roles/${id}`);
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <div className="space-y-3">
      {!custom && <UpgradeCard feature="staff.roles_custom" compact />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {roles.map(r => {
          const n = members.filter(m => m.roleId === r.id && m.status !== "deactivated").length;
          return (
            <Card key={r.id}>
              <div className="flex items-start justify-between gap-2">
                <div><b className="text-[15px]">{bn ? r.nameBn : r.name}</b><div className="mt-0.5 text-[12.5px] text-neutral-500">{tr(`${n} people · ${r.permissions.length} permissions`, `${n} জন · ${r.permissions.length}টি অনুমতি`)}</div></div>
                {r.system && <StatusBadge tone="neutral" dot={false}>{tr("System", "সিস্টেম")}</StatusBadge>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => go(`staff/roles/${r.id}`)}>{r.system || !manage ? tr("View", "দেখুন") : tr("Edit", "এডিট")}</Button>
                {manage && custom && r.id !== "role_owner" && <Button size="sm" variant="ghost" icon="layers" onClick={() => duplicate(r)}>{tr("Duplicate", "কপি")}</Button>}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function RoleEditor({ id }: { id: string }) {
  const { tr, bn } = useLocale();
  const { go } = useMerchantNav();
  const ent = useEntitlement();
  const can = useCan();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const writable = useWritable();
  const role = useShop(d => d.roles.find(r => r.id === id));
  const [v, setV] = useState(() => role ? { name: role.name, nameBn: role.nameBn, permissions: role.permissions, discountLimitPct: role.discountLimitPct } : null);
  const editable = !!role && !role.system && writable && can("staff.manage", { write: true }) && ent.can("staff.roles_custom");
  const has = useMemo(() => new Set(v?.permissions ?? []), [v]);
  if (!role || !v) return <Page title={tr("Role not found", "রোল পাওয়া যায়নি")} back={{ label: tr("Roles", "রোল"), to: "staff/roles" }}><EmptyState /></Page>;
  const toggle = (p: string) => setV({ ...v, permissions: has.has(p) ? v.permissions.filter(x => x !== p) : [...v.permissions, p] });
  const setModule = (keys: string[], on: boolean) => setV({ ...v, permissions: on ? [...new Set([...v.permissions, ...keys])] : v.permissions.filter(p => !keys.includes(p)) });
  const dirty = JSON.stringify(v) !== JSON.stringify({ name: role.name, nameBn: role.nameBn, permissions: role.permissions, discountLimitPct: role.discountLimitPct });
  const save = () => { try { run((d, c) => saveRoleTx(d, { id, ...v }, c)); toast(tr("Role saved", "রোল সেভ হয়েছে")); } catch (e) { toast(errorText(e), "error"); } };
  const ACTION: Record<string, [string, string]> = { view: ["View", "দেখা"], create: ["Create", "তৈরি"], edit: ["Edit", "এডিট"], delete: ["Delete", "মোছা"] };
  return (
    <Page title={bn ? role.nameBn : role.name} back={{ label: tr("Roles", "রোল"), to: "staff/roles" }}
      subtitle={role.system ? tr("System roles can't be changed. Duplicate it to make your own.", "সিস্টেম রোল বদলানো যায় না। নিজের মতো করতে কপি করুন।") : tr(`${v.permissions.length} of ${ALL_PERMISSIONS.length} permissions`, `${ALL_PERMISSIONS.length}টির মধ্যে ${v.permissions.length}টি অনুমতি`)}
      actions={editable && <>
        <Button variant="ghost" icon="trash" onClick={async () => { if (!(await confirm({ title: tr(`Delete ${role.name}?`, `${role.nameBn} মুছবেন?`), confirmLabel: tr("Delete role", "রোল মুছুন"), tone: "danger" }))) return; try { run((d, c) => deleteRoleTx(d, id, c)); go("staff/roles"); } catch (e) { toast(errorText(e), "error"); } }}>{tr("Delete", "মুছুন")}</Button>
        <Button disabled={!dirty} onClick={save}>{tr("Save", "সেভ")}</Button>
      </>}>
      <fieldset disabled={!editable} className="space-y-4">
        <Card>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextInput label={tr("Name (English)", "নাম (ইংরেজি)")} value={v.name} onChange={e => setV({ ...v, name: e.target.value })} />
            <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={v.nameBn} onChange={e => setV({ ...v, nameBn: e.target.value })} />
            <TextInput label={tr("Discount limit at the till (%)", "কাউন্টারে ছাড়ের সীমা (%)")} inputMode="numeric" value={String(v.discountLimitPct)} onChange={e => setV({ ...v, discountLimitPct: Math.min(100, Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || 0) })} hint={tr("Above this needs an approver's PIN", "এর বেশি হলে অনুমোদনকারীর পিন লাগবে")} />
          </div>
        </Card>
        <Card title={tr("Permissions", "অনুমতি")} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {PERM_MODULES.map(mod => {
              const keys = [...mod.actions.map(a => `${mod.key}.${a}`), ...(mod.special ?? []).map(s => s.key)];
              const all = keys.every(k => has.has(k));
              return (
                <li key={mod.key} className="px-4 py-3 sm:px-5">
                  <div className="flex items-center justify-between gap-3">
                    <b className="text-[14px]">{bn ? mod.bn : mod.en}</b>
                    {editable && <button type="button" onClick={() => setModule(keys, !all)} className="h-9 rounded-lg px-2 text-[12.5px] font-semibold text-neutral-600 hover:bg-neutral-100">{all ? tr("Clear", "সব বাদ") : tr("All", "সব")}</button>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {mod.actions.map(a => { const k = `${mod.key}.${a}`; return <Chip key={k} on={has.has(k)} onClick={() => toggle(k)} label={tr(ACTION[a][0], ACTION[a][1])} />; })}
                    {(mod.special ?? []).map(s => <Chip key={s.key} on={has.has(s.key)} onClick={() => toggle(s.key)} label={bn ? s.bn : s.en} special />)}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </fieldset>
    </Page>
  );
}
function Chip({ on, onClick, label, special }: { on: boolean; onClick: () => void; label: string; special?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick}
      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}>
      <Icon name={on ? "check" : special ? "shield" : "plus"} size={13} />{label}
    </button>
  );
}
