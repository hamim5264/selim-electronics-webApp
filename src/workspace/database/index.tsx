// /workspace/database: the tables themselves, for an owner of DevEngine (API mode, ADR-012).
import { lazy, Suspense, useEffect, useState } from "react";
import type { Unlocked } from "@devengine/contracts/database";
import { api, ApiError } from "../../api/client";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { Tabs, Textarea, useCan, useWs } from "../kit";
import { errorText } from "../wsData";
import Overview from "./Overview";
import { ask, giveUp, lock, opened, usePass } from "./pass";
import TableScreen from "./TableScreen";
import { say } from "../../brand";

const SchemaMap = lazy(() => import("./SchemaMap"));
/** In the address in the place of a table's name; no table is called that. */
const MAP = "map";

export default function Database() {
  const { route, go } = useWs(), can = useCan(), { pass } = usePass(), { date } = useLocale();
  if (!can("database.manage")) return <EmptyState icon="lock" title="Only for an owner" body={say("The database holds every shop's data, so only an owner of DevEngine can open it.")} />;
  const state = pass
    ? <Button variant="secondary" icon="lock" onClick={lock}>Lock now</Button>
    : <Button icon="lock" onClick={() => void ask()}>Open the rows</Button>;
  return (
    <div className="space-y-4 pb-20">
      {(!route.id || route.id === MAP) && <PageHeader eyebrow="Admin" title="Database" subtitle={pass ? `Open until ${date(pass.until, true).split(", ").pop()}. Everything you look at and change is in the audit log.` : "Sizes and structure are always here. Rows open after you type your password."} actions={state} />}
      {(!route.id || route.id === MAP) && <Tabs value={route.id === MAP ? "map" : "tables"} onChange={v => go(v === "map" ? "/database/map" : "/database")} tabs={[{ value: "tables", label: "Tables" }, { value: "map", label: "Map of all connections" }]} />}
      {route.id === MAP ? <Suspense fallback={null}><SchemaMap /></Suspense> : route.id ? <TableScreen key={route.id} name={route.id} state={state} /> : <Overview />}
      <Unlock />
    </div>
  );
}

function Unlock() {
  const { asking } = usePass();
  const [password, setPassword] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState<ApiError | null>(null), [failed, setFailed] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (!asking) { setPassword(""); setError(null); setFailed(""); } }, [asking]);
  const ready = password.length > 0 && reason.trim().length >= 10;
  const open = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setFailed("");
    try {
      opened(await api<Unlocked>("POST", "/platform/database/unlock", { password, reason: reason.trim() }, "platform"));
    } catch (e) {
      if (e instanceof ApiError && e.fieldMessage("current")) setError(e); else setFailed(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={asking} onClose={giveUp} title="Open the rows" size="sm" footer={<><Button variant="secondary" onClick={giveUp}>Cancel</Button><Button loading={busy} disabled={!ready} onClick={() => void open()}>Open for 30 minutes</Button></>}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void open(); }}>
        <p className="text-[13px] text-neutral-600">These are the real records of your shops and their customers. Say why you need them: the reason goes into the audit log, with every table you open and every change.</p>
        {failed && <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] font-medium text-red-900">{failed}</p>}
        <TextInput label="Your Super Admin password" type="password" autoComplete="current-password" autoFocus value={password} onChange={e => setPassword(e.target.value)} error={error ? "This isn't your password." : undefined} />
        <Textarea label="Why" rows={2} value={reason} onChange={setReason} placeholder="e.g. Rahim Store asked to correct a product" hint="10 letters or more" />
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** In the place of rows while they are closed. */
export function Closed() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100"><Icon name="lock" size={18} /></span>
      <p className="max-w-sm text-[13.5px] text-neutral-600">The rows are closed. Type your password to see and change them for 30 minutes.</p>
      <Button onClick={() => void ask()}>Open the rows</Button>
    </div>
  );
}
