// /workspace/overview: KPIs, trend, sign-ups by vertical, plan mix, needs-attention and status. API mode shows only
// what the server knows; its trend is the money that really came in.
import { useMemo, useState } from "react";
import { useLocale } from "../../i18n";
import { formatMoneyShort } from "../../i18n/format";
import { LIMIT_KEYS, UNLIMITED } from "../../entitlements";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { PageHeader, StatCard, StatusBadge } from "../../ui/Display";
import { useToast } from "../../ui/Toast";
import { LIFECYCLE, latestVersion, tenantMrr } from "../logic";
import { BarList, Card, LineChart, duration, useCan, useWs, VERTICAL_LABEL } from "../kit";
import { effectiveFor } from "../effective";
import { W, connected, errorText, useWsDb, wsNow } from "../wsData";
import { cashBack, cashIn } from "../reports";

const DAY = 86400000;

export default function Overview() {
  const db = useWsDb(d => d);
  const { money, num } = useLocale();
  const { go } = useWs();
  const can = useCan();
  const toast = useToast();
  const now = wsNow();
  const [busy, setBusy] = useState(false);

  // applications nobody decided on yet
  const waiting = connected ? db.platform.waiting ?? [] : db.platform.applications.filter(a => a.status === "pending");
  const m = useMemo(() => {
    const t = db.tenants;
    const mrr = t.reduce((s, x) => s + tenantMrr(x, db), 0);
    const paying = t.filter(x => tenantMrr(x, db) > 0).length;
    const count = (s: string) => t.filter(x => x.status === s).length;
    const since = (d: number) => t.filter(x => now.getTime() - new Date(x.createdAt).getTime() < d * DAY).length;
    const gone = new Set(db.platform.events.filter(e => (e.to === "closed" || e.to === "suspended") && now.getTime() - new Date(e.at).getTime() < 30 * DAY).map(e => e.tenantId));
    const churned = db.tenants.filter(t => gone.has(t.id) && (t.status === "closed" || t.status === "suspended")).length; // not the ones that came back
    // MRR trend: shops that existed at the end of each month, at today's price (an estimate; API mode has real payments).
    const trend = Array.from({ length: 6 }, (_, i) => {
      const end = new Date(now.getFullYear(), now.getMonth() - (5 - i) + 1, 0);
      end.setHours(23, 59, 59, 999);
      if (connected) {
        const start = new Date(end.getFullYear(), end.getMonth(), 1);
        return { label: end.toLocaleString("en-GB", { month: "short" }), value: db.platform.payments.filter(p => (cashIn(p) || cashBack(p)) && new Date(p.at) >= start && new Date(p.at) <= end).reduce((s, p) => s + p.amount, 0) };
      }
      const v = t.filter(x => new Date(x.createdAt) <= end).reduce((s, x) => s + tenantMrr(x, db), 0);
      return { label: end.toLocaleString("en-GB", { month: "short" }), value: i === 5 ? mrr : v };
    });
    const byVertical = Object.entries(t.filter(x => now.getTime() - new Date(x.createdAt).getTime() < 90 * DAY).reduce<Record<string, number>>((a, x) => ({ ...a, [x.vertical]: (a[x.vertical] ?? 0) + 1 }), {}))
      .map(([k, v]) => ({ label: VERTICAL_LABEL[k] ?? k, value: v })).sort((a, b) => b.value - a.value);
    const planMix = db.plans.map(p => {
      const ids = db.planVersions.filter(v => v.planId === p.id).map(v => v.id);
      const shops = t.filter(x => ids.includes(x.planVersionId) && !["rejected", "closed"].includes(x.status));
      return { label: p.nameEn, value: shops.length, hint: formatMoneyShort(shops.reduce((s, x) => s + tenantMrr(x, db), 0)) };
    }).filter(r => r.value > 0);

    // needs attention
    const attention: { icon: string; tone: "danger" | "warning" | "brand"; text: string; sub: string; path: string }[] = [];
    const claims = db.platform.desk?.claims.filter(c => c.status === "open") ?? [], names = db.platform.desk?.senders.filter(x => x.status === "requested").length ?? 0;
    if (db.platform.trouble?.jobsStopped) attention.push({ icon: "alertCircle", tone: "danger", text: "The background jobs have stopped", sub: "Nothing is billed, reminded or sent", path: "/settings/system" });
    if (db.platform.trouble?.problems) attention.push({ icon: "alertCircle", tone: "danger", text: `${db.platform.trouble.problems} problem${db.platform.trouble.problems === 1 ? "" : "s"} to look at`, sub: "See what went wrong", path: "/settings/problems" });
    claims.forEach(c => attention.push({ icon: "wallet", tone: "warning", text: `${t.find(x => x.id === c.tenantId)?.name ?? "A shop"} says it paid`, sub: `Check ${c.ref}`, path: "/billing/claims" }));
    if (names) attention.push({ icon: "send", tone: "brand", text: `${names} SMS sender name${names > 1 ? "s" : ""} to register`, sub: "Asked for by shops", path: "/billing/senders" });
    t.filter(x => ["past_due", "restricted"].includes(x.status)).forEach(x => attention.push({ icon: "wallet", tone: x.status === "restricted" ? "danger" : "warning", text: `${x.name} is ${LIFECYCLE[x.status].label.toLowerCase()}`, sub: connected ? x.district || `/${x.slug}` : `${x.district} · open invoice`, path: `/shops/${x.id}/billing` }));
    waiting.filter(a => now.getTime() - new Date(a.submittedAt).getTime() > 48 * 3600000).forEach(a => attention.push({ icon: "shield", tone: "warning", text: `${a.businessName} waiting ${duration((now.getTime() - new Date(a.submittedAt).getTime()) / 60000)}`, sub: "Verification over 48h", path: `/applications/${a.id}` }));
    db.platform.tickets.filter(k => k.status !== "solved" && new Date(k.slaDueAt) < now).forEach(k => attention.push({ icon: "clock", tone: "danger", text: `${k.number ?? k.id} SLA breached`, sub: k.subject, path: `/support/${k.id}` }));
    t.forEach(x => {
      if (!db.planVersions.some(v => v.id === x.planVersionId) || ["closed", "rejected"].includes(x.status)) return;
      const eff = effectiveFor(x, db, now);
      const full = LIMIT_KEYS.filter(k => eff.limits[k] !== UNLIMITED && eff.limits[k] > 0 && (x.usage[k] ?? 0) >= eff.limits[k]);
      if (full.length) attention.push({ icon: "alertCircle", tone: "brand", text: `${x.name} hit ${full.length === 1 ? "a limit" : `${full.length} limits`}`, sub: `${full.map(k => k.replace("limit.", "")).join(", ")} · upsell chance`, path: `/shops/${x.id}/usage` });
    });
    return { mrr, paying, count, since, churned, trend, byVertical, planMix, attention };
  }, [db, now.getDate()]); // eslint-disable-line react-hooks/exhaustive-deps

  const arpu = m.paying ? Math.round(m.mrr / m.paying) : 0;
  const churnPct = m.paying ? ((m.churned / (m.paying + m.churned)) * 100).toFixed(1) : "0.0";
  const gw = db.platform.settings.gateways;
  const sms = db.platform.settings.sms.providers;
  const couriers = db.platform.settings.couriers;
  const on = db.platform.couriersOn;
  const desk = db.platform.desk;
  const status = connected ? [
    { name: "Online payments", ok: !!desk?.gateway, sub: desk?.gateway === "live" ? "SSLCommerz, live" : desk?.gateway === "test" ? "SSLCommerz, test money" : "Not set up: shops pay by hand" },
    { name: "SMS", ok: !!desk?.sms.live, sub: desk?.sms.live ? desk.sms.provider : "Not set up: nothing is sent" },
    { name: "Email", ok: !!desk?.mail, sub: desk?.mail ? "On" : "Not set up: nothing is sent" },
    { name: "Couriers", ok: !!on?.on, sub: on ? `${num(on.on)} of ${num(on.total)} on` : "" },
    { name: "Store designs", ok: (db.platform.storeUse ?? []).some(u => u.live), sub: `${num((db.platform.storeUse ?? []).filter(u => u.live).length)} shop websites live` },
    { name: "Support", ok: !db.platform.tickets.some(k => k.status === "open"), sub: `${num(db.platform.tickets.filter(k => k.status === "open").length)} open tickets` },
    { name: "Feature flags", ok: true, sub: `${num(db.platform.flags.length)} set up` },
  ] : [
    { name: "API", ok: true, sub: "p95 182 ms" },
    { name: "Payments", ok: gw.some(g => g.enabled), sub: gw.filter(g => g.enabled).map(g => g.name).join(", ") || "All off" },
    { name: "SMS", ok: sms.some(s => s.enabled), sub: sms.filter(s => s.enabled).map(s => s.name).join(", ") || "All off" },
    { name: "Couriers", ok: couriers.some(c => c.enabled), sub: `${couriers.filter(c => c.enabled).length} of ${couriers.length} connected` },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Platform"
        title="Overview"
        subtitle={`${num(db.tenants.length)} ${db.tenants.length === 1 ? "shop" : "shops"} · ${num(waiting.length)} waiting for verification`}
        actions={can("billing.manage") && (
          <Button variant="secondary" icon="rotateCcw" loading={busy} onClick={async () => {
            setBusy(true);
            try { const out = await W.runBilling(); toast(out.length ? `Billing jobs: ${out.slice(0, 4).join(" · ")}${out.length > 4 ? ` and ${out.length - 4} more` : ""}` : "Billing jobs ran: nothing to change"); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
          }}>Run billing jobs</Button>
        )}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="MRR" value={money(m.mrr, { decimals: 0 })} sub={`ARR ${formatMoneyShort(m.mrr * 12)}`} trend={connected ? undefined : "up"} icon="trendUp" />
        <StatCard label="Paying shops" value={num(m.paying)} sub={`ARPU ${money(arpu, { decimals: 0 })}`} icon="store" />
        <StatCard label="New sign-ups" value={num(m.since(7))} sub={`${num(m.since(30))} in 30 days`} trend={connected ? undefined : "up"} icon="userPlus" />
        <StatCard label="Churn (30 days)" value={`${churnPct}%`} sub={`${m.churned} suspended or closed`} trend={m.churned ? "down" : undefined} icon="activity" />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {(["active", "trialing", "past_due", "restricted", "suspended", "pending_review"] as const).map(s => (
          <button key={s} onClick={() => go(`/shops?status=${s}`)} className="flex shrink-0 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] hover:border-black">
            <StatusBadge tone={LIFECYCLE[s].tone}>{LIFECYCLE[s].label}</StatusBadge>
            <span className="font-bold tabular-nums">{m.count(s)}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card title={connected ? "Money received" : "MRR trend"} subtitle={connected ? "Last 6 months, less refunds" : "Last 6 months · estimated from shop start dates"}>
          <LineChart points={m.trend} format={v => money(v, { decimals: 0 })} />
        </Card>
        <Card title="Needs attention" subtitle={`${m.attention.length} ${m.attention.length === 1 ? "item" : "items"}`} pad={false}>
          <ul className="max-h-[300px] divide-y divide-neutral-100 overflow-y-auto">
            {m.attention.length === 0 && <li className="p-5 text-[13px] text-neutral-500">All clear.</li>}
            {m.attention.map((a, i) => (
              <li key={i}>
                <button onClick={() => go(a.path)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${a.tone === "danger" ? "bg-red-50 text-red-600" : a.tone === "warning" ? "bg-amber-50 text-amber-700" : "bg-cyan-50 text-cyan-800"}`}><Icon name={a.icon} size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-black">{a.text}</span>
                    <span className="block truncate text-[12px] text-neutral-500">{a.sub}</span>
                  </span>
                  <Icon name="chevronRight" size={14} className="text-neutral-400" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Sign-ups by vertical" subtitle="Last 90 days"><BarList rows={m.byVertical} /></Card>
        <Card title="Plan mix" subtitle="Shops · MRR"><BarList rows={m.planMix} /></Card>
        <Card title={connected ? "Set up" : "System status"} subtitle={connected ? undefined : "Demo figures"} className="md:col-span-2 xl:col-span-1">
          <ul className="grid grid-cols-2 gap-2">
            {status.map(s => (
              <li key={s.name} className="rounded-xl border border-neutral-200 p-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-black">
                  <span className={`h-2 w-2 rounded-full ${s.ok ? "bg-brand" : "bg-red-500"}`} />{s.name}
                </div>
                <div className="mt-1 text-[12px] leading-snug text-neutral-500">{s.ok || connected ? s.sub : "Down / disabled"}</div>
              </li>
            ))}
          </ul>
          <div className="mt-3 text-[12px] text-neutral-500">Latest plan versions: {db.plans.map(p => `${p.nameEn} v${latestVersion(db.planVersions, p.id)?.version ?? 1}`).join(" · ")}</div>
        </Card>
      </div>
    </div>
  );
}
