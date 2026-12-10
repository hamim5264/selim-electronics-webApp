// Prototype-only controls: switch the shop's plan and lifecycle status, simulate slow network and errors.
// Removed from production builds in phase H (only rendered when VITE_DATA_SOURCE !== "api").
import { useEntitlement, type LifecycleStatus } from "../../entitlements";
import { mockStore, useMockDb } from "../../data/mock/store";
import { useLocale } from "../../i18n";
import Sheet from "../../ui/Sheet";
import Button from "../../ui/Button";
import { Select, Toggle } from "../../ui/Form";
import { UsagePanel } from "../../entitlements/ui";
import { useToast } from "../../ui/Toast";
import { shopStore } from "../../data/shop/store";
import { useShopRun } from "../../data/shop/actions";
import { verifyStock } from "../../data/shop/stock";

const STATUSES: LifecycleStatus[] = ["trialing", "active", "past_due", "restricted", "suspended", "pending_review"];

export default function DemoControls({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, settings } = useLocale();
  const { tenant } = useEntitlement();
  const toast = useToast();
  const run = useShopRun();
  const bn = settings.lang === "bn";
  const plans = useMockDb(db => db.plans);
  const versions = useMockDb(db => db.planVersions);
  const mock = useMockDb(db => db.settings);
  const options = plans
    .slice()
    .sort((a, b) => a.sort - b.sort)
    .map(p => {
      const v = versions.filter(x => x.planId === p.id).sort((a, b) => b.version - a.version)[0];
      return { value: v?.id ?? "", label: `${settings.lang === "bn" ? p.nameBn : p.nameEn} (v${v?.version ?? "?"})` };
    });

  return (
    <Sheet open={open} onClose={onClose} title={t("demo.title")}>
      <p className="mb-5 rounded-2xl bg-cyan-50 px-4 py-3 text-[12.5px] leading-relaxed text-cyan-900">{t("demo.body")}</p>
      <div className="space-y-4">
        <Select
          label={t("demo.plan")}
          value={tenant.planVersionId}
          onChange={v => { mockStore.updateTenant(tenant.slug, x => ({ ...x, planVersionId: v })); toast("Plan changed"); }}
          options={options}
        />
        <Select
          label={t("demo.status")}
          value={tenant.status}
          onChange={v => mockStore.updateTenant(tenant.slug, x => ({ ...x, status: v as LifecycleStatus, trialEndsAt: v === "trialing" ? new Date(Date.now() + 5 * 86400000).toISOString() : x.trialEndsAt }))}
          options={STATUSES.map(s => ({ value: s, label: s.replace("_", " ") }))}
        />
        <div className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 px-4">
          <Toggle label={t("demo.latency")} checked={mock.latencyMs[0] >= 1000} onChange={v => mockStore.update(db => ({ ...db, settings: { ...db.settings, latencyMs: v ? [1000, 2000] : [150, 400] } }))} />
          <Toggle label={t("demo.errors")} checked={mock.errorRate > 0} onChange={v => mockStore.update(db => ({ ...db, settings: { ...db.settings, errorRate: v ? 0.2 : 0 } }))} />
        </div>
        <section>
          <h3 className="mb-3 text-[13px] font-bold text-black">{t("plan.usage")}</h3>
          <UsagePanel />
        </section>
        <section className="space-y-2 rounded-2xl border border-neutral-200 p-4">
          <h3 className="text-[13px] font-bold text-black">{bn ? "এই দোকানের ডেটা" : "This shop's data"}</h3>
          <Button variant="secondary" block icon="shield" onClick={() => {
            const r = verifyStock(shopStore.get(tenant));
            toast(r.ok ? (bn ? `স্টক ঠিক আছে (${r.checked}টি)` : `Stock verified: ${r.checked} levels match their movements`) : (bn ? `${r.mismatches.length}টি অমিল` : `${r.mismatches.length} stock levels don't match`), r.ok ? "success" : "error");
          }}>{bn ? "স্টক যাচাই" : "Verify stock"}</Button>
          <Button variant="secondary" block icon="sparkle" onClick={() => { localStorage.removeItem(`devengine_onboarding_draft_${tenant.id}`); run(d => ({ ...d, onboarding: { ...d.onboarding, done: false, step: 0 } })); onClose(); }}>{bn ? "সেটআপ উইজার্ড আবার চালান" : "Restart setup wizard"}</Button>
          <Button variant="secondary" block icon="rotateCcw" onClick={() => { shopStore.reset(tenant); toast(bn ? "দোকানের ডেটা রিসেট হয়েছে" : "Shop data reset"); }}>{bn ? "দোকানের ডেটা রিসেট" : "Reset shop data"}</Button>
        </section>
        <Button variant="secondary" block icon="rotateCcw" onClick={() => { mockStore.reset(); toast("Demo data reset"); }}>
          {t("demo.reset")}
        </Button>
      </div>
    </Sheet>
  );
}
