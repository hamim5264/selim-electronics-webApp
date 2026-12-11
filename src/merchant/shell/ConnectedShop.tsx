// API mode: loads /t/:slug/context for the signed-in member before the shop opens. Signed out →
// the shop's sign-in page; not a member (or no such shop) → a clear message, never another shop's data.
import { useCallback, useEffect, useState } from "react";
import type { ContextResponse } from "@devengine/contracts/context";
import { ApiError, api } from "../../api/client";
import { useShopSession } from "../../api/shopSession";
import type { SupportSessionView } from "@devengine/contracts/access";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";

type State = { kind: "loading" } | { kind: "ready"; ctx: ContextResponse } | { kind: "missing" } | { kind: "error"; message: string };

export default function ConnectedShop({ slug, onSignIn, onHome, onOpen, children }: {
  slug: string;
  onSignIn: () => void;
  onHome: () => void;
  /** opens another of the member's shops */
  onOpen: (slug: string) => void;
  children: (ctx: ContextResponse) => React.ReactNode;
}) {
  const session = useShopSession();
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      setState({ kind: "ready", ctx: await api<ContextResponse>("GET", `/t/${encodeURIComponent(slug)}/context`, undefined, "shop") });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState({ kind: "missing" });
      else if (!(e instanceof ApiError && e.status === 401)) setState({ kind: "error", message: e instanceof Error ? e.message : "Could not open the shop." });
    }
  }, [slug]);

  useEffect(() => {
    if (session.status === "signedOut") onSignIn();
    if (session.status === "signedIn") void load();
  }, [session.status, load, onSignIn]);

  // Plan changes, pauses and lifecycle changes made by Super Admin show up within a few minutes;
  // while a support session is open, every 30 seconds.
  const supportOpen = state.kind === "ready" && !!state.ctx.support;
  useEffect(() => {
    if (state.kind !== "ready") return;
    const id = setInterval(() => void load(), supportOpen ? 30_000 : 5 * 60_000);
    return () => clearInterval(id);
  }, [state.kind, supportOpen, load]);

  if (state.kind === "ready") {
    const { ctx } = state;
    return (
      <>
        {ctx.support && ctx.member.isOwner && !ctx.viaSupport && <SupportBanner slug={slug} s={ctx.support} onChange={load} />}
        {children(ctx)}
      </>
    );
  }
  if (state.kind === "loading" || session.status !== "signedIn") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-black border-t-brand" aria-label="Loading" />
      </div>
    );
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 text-center sm:p-8">
        <h1 className="text-[22px] font-black tracking-tight text-black">{state.kind === "missing" ? "You don't have access to this shop" : "The shop could not be opened"}</h1>
        <p className="mt-2 text-[14px] text-neutral-600">
          {state.kind === "missing"
            ? `There's no shop at /${slug} that ${session.me?.user.name ?? "your account"} belongs to. Ask the shop owner to add you, or open one of your shops.`
            : state.message}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          {state.kind === "error" && <Button variant="primary" onClick={() => void load()}>Try again</Button>}
          {session.me?.memberships.map(m => (
            <Button key={m.tenantId} variant="secondary" onClick={() => onOpen(m.slug)}>Open {m.name}</Button>
          ))}
          <Button variant="ghost" onClick={onHome}>Back to DevEngine</Button>
        </div>
      </div>
    </main>
  );
}

/** The owner's consent bar for DevEngine support (design §6.4): allow, decline, or end it. */
function SupportBanner({ slug, s, onChange }: { slug: string; s: SupportSessionView; onChange: () => Promise<void> }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (decision: "approve" | "decline" | "end", done: string) => {
    setBusy(true);
    try {
      await api("POST", `/t/${encodeURIComponent(slug)}/support-sessions/${s.id}/${decision}`, {}, "shop");
      toast(done);
      await onChange();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update the support session.", "error");
    } finally {
      setBusy(false);
    }
  };
  const until = s.endsAt ? new Date(s.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const active = s.status === "active";
  return (
    <div role="status" className={`sticky top-0 z-[60] border-b px-4 py-2.5 text-[13px] sm:px-6 ${s.emergency ? "border-red-200 bg-red-50 text-red-950" : "border-amber-200 bg-amber-50 text-amber-950"}`}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1">
          {active
            ? <><b>{s.emergency ? "Emergency access:" : "DevEngine support is in your shop"}</b> {s.staffName}, until {until}. Every screen they open is in your activity log. <span className="text-neutral-600">Reason: {s.reason}</span></>
            : <><b>{s.staffName} from DevEngine support asks to open your shop for 60 minutes.</b> <span className="text-neutral-600">Reason: {s.reason}.</span> They can't take payments or change money.</>}
        </p>
        <div className="flex gap-2">
          {active ? (
            <Button size="sm" variant="secondary" loading={busy} onClick={() => void act("end", "Support session ended")}>End now</Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" loading={busy} onClick={() => void act("decline", "Request declined")}>Decline</Button>
              <Button size="sm" loading={busy} onClick={async () => {
                if (await confirm({ title: "Let DevEngine support in?", body: `${s.staffName} can see and fix your shop's settings and data for 60 minutes. You can end it at any time.`, confirmLabel: "Allow for 60 minutes" })) void act("approve", "Support can open your shop for 60 minutes");
              }}>Allow</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
