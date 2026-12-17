// /workspace/team: DevEngine staff, roles (doc §5.9), 2FA and last login.
import { useState } from "react";
import type { PlatformRole } from "../../data/types";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { W, connected, errorText, useWsDb, wsNow } from "../wsData";
import { ROLE_LABEL, roleCan, type Permission } from "../logic";
import { Card, NoPermission, relTime, useCan, useMember, useWs } from "../kit";
import { say } from "../../brand";

const ROLES = Object.keys(ROLE_LABEL) as PlatformRole[];
const PERMS: { key: Permission; label: string }[] = [
  { key: "applications.decide", label: "Approve shops" }, { key: "tenants.control", label: "Plans, overrides, status" }, { key: "billing.manage", label: "Billing & coupons" },
  { key: "catalogue.edit", label: "Plans & catalogue" }, { key: "support.access", label: "Support sessions" }, { key: "support.emergency", label: "Emergency access" },
  { key: "content.edit", label: "Website & announcements" }, { key: "settings.edit", label: "Platform settings" }, { key: "team.manage", label: "Manage team" },
];

export default function Team() {
  const members = useWsDb(d => d.platform.members);
  const me = useMember();
  const { go } = useWs();
  const can = useCan();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<PlatformRole>("support");
  /** API mode: the setup link to send to the new member (shown once) */
  const [link, setLink] = useState<{ name: string; url: string; reset?: boolean } | null>(null);
  const confirm = useConfirm();
  const fail = (e: unknown) => toast(errorText(e), "error");
  const setRoleOf = (id: string, name: string, r: PlatformRole) => W.updateMember(id, { role: r }).then(() => toast(`${name} is now ${ROLE_LABEL[r]}`), fail);
  const setAccess = (id: string, disabled: boolean) => W.updateMember(id, { status: disabled ? "active" : "disabled" }).then(() => toast(disabled ? "Access restored" : "Access disabled"), fail);
  const newPassword = async (m: { id: string; name: string }) => {
    if (await confirm({ title: `A new password for ${m.name}?`, body: "You get a link to send them. Their old password works until they use it. The link works once, for an hour.", confirmLabel: "Make the link" })) W.resetMember(m.id, "password").then(url => url && setLink({ name: m.name, url, reset: true }), fail);
  };
  const newPhone = async (m: { id: string; name: string }) => {
    if (await confirm({ title: `Reset the two-step sign-in of ${m.name}?`, body: "For a lost or new phone. They are signed out, and at the next sign-in they scan a new code with their password. Be sure it is really them who asks.", confirmLabel: "Reset", tone: "danger" })) W.resetMember(m.id, "2fa").then(() => toast(`${m.name} sets up a new authenticator at the next sign-in`), fail);
  };
  const now = wsNow();
  const manage = can("team.manage");
  const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Admin" title="Platform team" subtitle={say("People at DevEngine who can open this workspace.")} actions={manage && <Button icon="userPlus" onClick={() => setOpen(true)}>Invite</Button>} />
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
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label={`Role for ${m.name}`} value={m.role} onChange={e => { void setRoleOf(m.id, m.name, e.target.value as PlatformRole); }} className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px]">
                    {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                  {connected && m.status === "active" && <>
                    <Button size="sm" variant="ghost" onClick={() => void newPassword(m)}>New password</Button>
                    {m.totp && <Button size="sm" variant="ghost" onClick={() => void newPhone(m)}>Reset 2FA</Button>}
                  </>}
                  {connected && m.status === "invited"
                    ? <Button size="sm" variant="ghost" onClick={() => { W.reinviteMember(m.id).then(url => setLink({ name: m.name, url }), fail); }}>New link</Button>
                    : <Button size="sm" variant="ghost" onClick={() => { void setAccess(m.id, m.status === "disabled"); }}>{m.status === "disabled" ? "Enable" : "Disable"}</Button>}
                </div>
              ) : <div className="flex items-center gap-2"><span className="rounded-lg bg-neutral-100 px-2.5 py-1 text-[12px] font-semibold">{ROLE_LABEL[m.role]}</span>{connected && m.id === me.id && <Button size="sm" variant="ghost" onClick={() => go("/account")}>My account</Button>}</div>}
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
        <Button disabled={name.trim().length < 2 || !validEmail} onClick={() => {
          const who = name.trim();
          W.inviteMember(who, email.trim(), role).then(url => {
            setOpen(false); setName(""); setEmail("");
            if (url) setLink({ name: who, url });
            else toast(`Invite sent to ${email} (simulated)`);
          }, fail);
        }}>{connected ? "Create invite" : "Send invite"}</Button>
      </>}>
        <div className="space-y-4">
          <TextInput label="Name" value={name} onChange={e => setName(e.target.value)} />
          <TextInput label="Work email" type="email" value={email} onChange={e => setEmail(e.target.value)} error={email && !validEmail ? "Enter a valid email" : undefined} />
          <Select label="Role" value={role} onChange={v => setRole(v as PlatformRole)} options={ROLES.map(r => ({ value: r, label: ROLE_LABEL[r] }))} hint="They must turn on 2FA at first sign-in." />
        </div>
      </Dialog>

      <Dialog open={!!link} onClose={() => setLink(null)} title={link?.reset ? "Send this password link" : "Send this setup link"} footer={<>
        <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(link?.url ?? "").then(() => toast("Link copied")); }}>Copy link</Button>
        <Button onClick={() => setLink(null)}>Done</Button>
      </>}>
        <p className="text-[13px] text-neutral-600">Send it to <b>{link?.name}</b> privately (WhatsApp or email). {link?.reset ? "It works once, for one hour. They choose a new password; their authenticator app stays." : "It works once, for 7 days. They choose a password, then set up 2-step sign-in."} This link isn't shown again.</p>
        <div className="mt-3 break-all rounded-xl bg-neutral-50 p-3 font-mono text-[12px]">{link?.url}</div>
      </Dialog>
    </div>
  );
}
