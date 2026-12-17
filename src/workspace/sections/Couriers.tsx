// /workspace/couriers: every courier shops can use (API mode). A new one is added here, while DevEngine is live.
import { useEffect, useState } from "react";
import type { CourierAdminView } from "@devengine/contracts/couriers";
import { api } from "../../api/client";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { ErrorState } from "../../ui/States";
import { Card, useCan, useWs } from "../kit";
import { errorText } from "../wsData";
import CourierEditor, { EMPTY } from "./couriers/Editor";

export default function Couriers() {
  const { route, go } = useWs();
  const canEdit = useCan()("settings.edit");
  const [list, setList] = useState<CourierAdminView[] | null>(null);
  const [error, setError] = useState("");
  const load = () => { setError(""); api<CourierAdminView[]>("GET", "/platform/couriers", undefined, "platform").then(setList, e => setError(errorText(e))); };
  useEffect(load, []);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!list) return <div className="flex h-64 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;

  if (route.id) {
    const saved = route.id === "new" ? null : list.find(c => c.key === route.id) ?? null;
    const from = route.id === "new" ? list.find(c => c.key === route.tab) : undefined;
    if (saved || route.id === "new") {
      const start = saved?.definition ?? (from ? { ...from.definition, key: "", name: `${from.definition.name} copy` } : EMPTY);
      return <CourierEditor key={saved ? `${saved.key}:${saved.version}:${saved.active}` : `new:${route.tab ?? ""}`} start={start} saved={saved} onBack={() => go("/couriers")} onSaved={(next, key) => { setList(next); go(`/couriers/${key}`); }} />;
    }
  }
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Couriers" subtitle="What shops can book with. Add any courier by filling in its API: no code and no new release. Shops only type in their own keys." actions={canEdit ? <Button icon="plus" onClick={() => go("/couriers/new")}>Add a courier</Button> : undefined} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map(c => (
          <Card key={c.key}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-black text-[13px] font-bold text-white">{c.definition.name.slice(0, 2).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-bold">{c.definition.name}</span><StatusBadge tone={c.active ? "success" : "neutral"}>{c.active ? "On" : "Off"}</StatusBadge></div>
                <p className="mt-0.5 text-[12.5px] text-neutral-500">{c.definition.api ? [c.definition.webhook && "reports by itself", c.definition.status && "can be asked", c.definition.cancel && "can cancel", c.definition.areas && "own areas"].filter(Boolean).join(" · ") || "booking only" : "booked by hand"} · {c.shops} shop{c.shops === 1 ? "" : "s"}</p>
                {c.unknownWords.length > 0 && <p className="mt-1 text-[12.5px] font-semibold text-amber-700">{c.unknownWords.length} status word{c.unknownWords.length === 1 ? "" : "s"} without a meaning</p>}
              </div>
            </div>
            <div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" onClick={() => go(`/couriers/${c.key}`)}>{canEdit ? "Open" : "Look"}</Button>{canEdit && c.definition.api && <Button size="sm" variant="ghost" icon="copy" onClick={() => go(`/couriers/new/${c.key}`)}>Start a new one from this</Button>}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}
