// /workspace/team: DevEngine staff, roles (doc §5.9), 2FA and last login.
import { useState } from "react";
import { mockNow, useMockDb } from "../../data/mock/store";
import type { PlatformRole } from "../../data/types";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { inviteMember, updateMember } from "../actions";
import { ROLE_LABEL, roleCan, type Permission } from "../logic";
import { Card, NoPermission, relTime, useCan, useMember } from "../kit";

const ROLES = Object.keys(ROLE_LABEL) as PlatformRole[];
const PERMS: { key: Permission; label: string }[] = [
  { key: "applications.decide", label: "Approve shops" }, { key: "tenants.control", label: "Plans, overrides, status" }, { key: "billing.manage", label: "Billing & coupons" },
  { key: "catalogue.edit", label: "Plans & catalogue" }, { key: "support.access", label: "Support sessions" }, { key: "support.emergency", label: "Emergency access" },
  { key: "content.edit", label: "Website & announcements" }, { key: "settings.edit", label: "Platform settings" }, { key: "team.manage", label: "Manage team" },
];

export default function Team() {
  const members = useMockDb(d => d.platform.members);
  const me = useMember();
  const can = useCan();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<PlatformRole>("support");
  const now = mockNow();
  const manage = can("team.manage");
  const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Admin" title="Platform team" subtitle="People at DevEngine who can open this workspace." actions={manage && <Button icon="userPlus" onClick={() => setOpen(true)}>Invite</Button>} />
      {!manage && <NoPermission what="change the team" />}
      <Card pad={false}>
        <ul className="divide-y divide-neutral-100">
          {members.map(m => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
              <Avatar src={m.avatar} name={m.name} size={38} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-black">{m.name}{m.id === me.id && <span className="text-[11px] font-medium text-neutral-400">you</span>}</div>
                <div className="truncate text-[12px] text-neutral-500">{m.email} · {m.lastLoginAt ? `last login ${relTime(m.lastLoginAt, now)}` : "never signed in"}</div>
              </div>
              <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${m.totp ? "text-cyan-800" : "text-amber-700"}`}><Icon name={m.totp ? "shield" : "alertCircle"} size={13} />{m.totp ? "2FA on" : "No 2FA"}</span>
              <StatusBadge tone={m.status === "active" ? "success" : m.status === "invited" ? "warning" : "neutral"}>{m.status}</StatusBadge>
              {manage && m.id !== me.id ? (
                <div className="flex items-center gap-2">
                  <select aria-label={`Role for ${m.name}`} value={m.role} onChange={e => { updateMember(m.id, { role: e.target.value as PlatformRole }); toast(`${m.name} is now ${ROLE_LABEL[e.target.value as PlatformRole]}`); }} className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px]">
                    {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                  <Button size="sm" variant="ghost" onClick={() => { updateMember(m.id, { status: m.status === "disabled" ? "active" : "disabled" }); toast(m.status === "disabled" ? "Access restored" : "Access disabled"); }}>{m.status === "disabled" ? "Enable" : "Disable"}</Button>
                </div>
              ) : <span className="rounded-lg bg-neutral-100 px-2.5 py-1 text-[12px] font-semibold">{ROLE_LABEL[m.role]}</span>}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Role matrix" subtitle="What each role can change. Everyone can view." pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[12.5px]">
            <thead><tr className="border-b border-neutral-100 text-left text-neutral-500"><th className="px-4 py-2.5 font-semibold sm:px-5">Permission</th>{ROLES.map(r => <th key={r} className="px-3 py-2.5 text-center font-semibold">{ROLE_LABEL[r]}</th>)}</tr></thead>
            <tbody>{PERMS.map(p => (
              <tr key={p.key} className="border-b border-neutral-100 last:border-0">
                <td className="px-4 py-2.5 font-medium text-black sm:px-5">{p.label}</td>
                {ROLES.map(r => <td key={r} className="px-3 py-2.5 text-center">{roleCan(r, p.key) ? <Icon name="check" size={15} className="mx-auto text-cyan-700" stroke={2.4} /> : <span className="text-neutral-300">—</span>}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      <Dialog open={open} onClose={() => setOpen(false)} title="Invite a team member" footer={<>
        <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={name.trim().length < 2 || !validEmail} onClick={() => { inviteMember(name.trim(), email.trim(), role); setOpen(false); setName(""); setEmail(""); toast(`Invite sent to ${email} (simulated)`); }}>Send invite</Button>
      </>}>
        <div className="space-y-4">
          <TextInput label="Name" value={name} onChange={e => setName(e.target.value)} />
          <TextInput label="Work email" type="email" value={email} onChange={e => setEmail(e.target.value)} error={email && !validEmail ? "Enter a valid email" : undefined} />
          <Select label="Role" value={role} onChange={v => setRole(v as PlatformRole)} options={ROLES.map(r => ({ value: r, label: ROLE_LABEL[r] }))} hint="They must turn on 2FA at first sign-in." />
        </div>
      </Dialog>
    </div>
  );
}
