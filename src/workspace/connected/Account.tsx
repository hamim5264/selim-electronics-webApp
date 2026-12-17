// /workspace/account: the signed-in team member's own name, password, authenticator app and sign-ins (API mode).
import { useCallback, useEffect, useState } from "react";
import type { AccountView, TotpStart } from "@devengine/contracts/shop-care";
import { api } from "../../api/client";
import { usePlatformSession } from "../../api/platformSession";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Qr from "../../ui/Qr";
import { ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, KV, relTime } from "../kit";
import { ROLE_LABEL } from "../logic";
import { errorText } from "../wsData";
import { loadPlatformState } from "./platformState";
import { saveAvatar } from "../../api/pictures";
import Avatar from "../../ui/Avatar";
import PicturePicker from "../../ui/PicturePicker";

/** "Chrome on Mac" from the browser's own description of itself. */
export function deviceName(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  const system = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return browser && system ? `${browser} on ${system}` : browser || system || "Unknown device";
}
export const keyGroups = (s: string) => s.replace(/(.{4})/g, "$1 ").trim();
const P = "platform" as const;

export default function Account() {
  const { date } = useLocale(), toast = useToast(), confirm = useConfirm(), session = usePlatformSession();
  const [me, setMe] = useState<AccountView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => api<AccountView>("GET", "/platform/auth/account", undefined, P).then(a => { setMe(a); setName(a.name); setError(null); }, e => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);
  const act = async (what: string, work: () => Promise<unknown>, done: string) => {
    setBusy(what);
    try { await work(); await load(); toast(done); return true; } catch (e) { toast(errorText(e), "error"); return false; } finally { setBusy(""); }
  };
  const photo = async (file: File | null) => {
    await saveAvatar(P, "/platform/auth/account/avatar", file);
    await Promise.all([load(), session.reload(), loadPlatformState()]);
    toast(file ? "Photo saved" : "Photo removed");
  };
  if (!me) return error ? <ErrorState message={error} onRetry={() => void load()} /> : <div className="flex h-64 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;
  const others = me.sessions.filter(s => !s.current);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Admin" title="My account" subtitle={me.email} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="About you">
          <div className="mb-5">
            <PicturePicker label="Photo" has={!!me.avatar} preview={<Avatar src={me.avatar} name={me.name} size={72} />} describe={errorText} hint="Everybody can see it: your team, and shops beside your answers."
              onPick={file => photo(file)} onRemove={() => photo(null)} />
          </div>
          <form className="space-y-4" onSubmit={e => { e.preventDefault(); void act("name", () => api("PATCH", "/platform/auth/account", { name: name.trim() }, P).then(() => Promise.all([session.reload(), loadPlatformState()])), "Name saved"); }}>
            <TextInput label="Name" value={name} maxLength={80} autoComplete="name" onChange={e => setName(e.target.value)} hint="The team sees it in the audit log, and shops see it on your answers." />
            <div className="divide-y divide-neutral-100">
              <KV k="Email" v={<span className="break-all">{me.email}</span>} />
              <KV k="Role" v={ROLE_LABEL[me.role as keyof typeof ROLE_LABEL] ?? me.role} />
              <KV k="Last sign-in" v={me.lastLoginAt ? date(me.lastLoginAt, true) : "—"} />
            </div>
            <Button type="submit" loading={busy === "name"} disabled={name.trim().length < 2 || name.trim() === me.name}>Save name</Button>
          </form>
        </Card>
        <Password busy={busy === "password"} onSave={(current, next) => act("password", () => api("POST", "/platform/auth/account/password", { current, next }, P), "Password changed. You are signed out everywhere else.")} />
        <Authenticator since={me.totpSince} onDone={() => { void load(); toast("The new authenticator works now. The old one has stopped."); }} />
        <Card title="Where you are signed in" actions={others.length > 0 && <Button size="sm" variant="secondary" loading={busy === "others"} onClick={async () => { if (await confirm({ title: "Sign out everywhere else?", body: "Every other browser and phone has to sign in again. This one stays.", confirmLabel: "Sign out the others" })) void act("others", () => api("DELETE", "/platform/auth/account/sessions", undefined, P), "Signed out everywhere else"); }}>Sign out the others</Button>} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {me.sessions.map(s => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px] sm:px-5">
                <div className="min-w-0"><b className="block truncate">{deviceName(s.device)}</b><span className="block text-[12px] text-neutral-500">{s.ip || "unknown address"} · since {date(s.startedAt, true)}</span></div>
                {s.current ? <StatusBadge tone="brand">this one</StatusBadge> : <div className="flex items-center gap-2"><span className="hidden text-[12px] text-neutral-500 sm:inline">used {relTime(s.usedAt, new Date())}</span><Button size="sm" variant="ghost" loading={busy === s.id} onClick={() => void act(s.id, () => api("DELETE", `/platform/auth/account/sessions/${s.id}`, undefined, P), "Signed out there")}>Sign out</Button></div>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Password({ busy, onSave }: { busy: boolean; onSave: (current: string, next: string) => Promise<boolean> }) {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const differ = !!f.again && f.next !== f.again;
  return (
    <Card title="Password">
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void onSave(f.current, f.next).then(ok => { if (ok) setF({ current: "", next: "", again: "" }); }); }}>
        <TextInput label="Password now" type="password" autoComplete="current-password" value={f.current} onChange={set("current")} />
        <TextInput label="New password" type="password" autoComplete="new-password" value={f.next} onChange={set("next")} hint="At least 12 characters." />
        <TextInput label="New password again" type="password" autoComplete="new-password" value={f.again} onChange={set("again")} error={differ ? "The two passwords differ." : undefined} />
        <Button type="submit" loading={busy} disabled={!f.current || f.next.length < 12 || f.next !== f.again}>Change password</Button>
      </form>
    </Card>
  );
}

/** A new phone: the password gives a new key, a code from it turns it on. Until then the old one keeps working. */
function Authenticator({ since, onDone }: { since: string | null; onDone: () => void }) {
  const { date } = useLocale();
  const [password, setPassword] = useState("");
  const [start, setStart] = useState<TotpStart | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(""); try { await work(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } };
  const reset = () => { setStart(null); setCode(""); setPassword(""); setError(""); };
  return (
    <Card title="Authenticator app" subtitle={since ? `Set up on ${date(since)}` : undefined}>
      {!start ? (
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { setStart(await api<TotpStart>("POST", "/platform/auth/account/totp", { password }, P)); setPassword(""); }); }}>
          <p className="text-[13px] text-neutral-600">Got a new phone? Move the six-digit codes to it here, while the old one still works.</p>
          <TextInput label="Password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} error={error || undefined} />
          <Button type="submit" variant="secondary" loading={busy} disabled={!password}>Set up another phone</Button>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { await api("POST", "/platform/auth/account/totp/confirm", { ticket: start.ticket, code }, P); reset(); onDone(); }); }}>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <Qr text={start.otpauthUrl} label="QR code for your authenticator app" size={168} />
            <div className="min-w-0 space-y-2 text-[13px] text-neutral-600">
              <p>Scan it with Google Authenticator, Microsoft Authenticator, Authy or 1Password.</p>
              <p>Can't scan? Type this key: <span className="mt-1 block select-all break-all rounded-lg bg-neutral-100 p-2 font-mono text-[12.5px] text-black">{keyGroups(start.secret)}</span></p>
            </div>
          </div>
          <TextInput label="Code the app shows now" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} error={error || undefined} />
          <div className="flex gap-2"><Button type="submit" loading={busy} disabled={code.length !== 6}>Use this phone</Button><Button type="button" variant="secondary" onClick={reset}>Cancel</Button></div>
        </form>
      )}
    </Card>
  );
}
