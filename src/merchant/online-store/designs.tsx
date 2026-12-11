// The shop's access to store themes, templates and palettes (rules from Super Admin → Store designs).
import { useMemo } from "react";
import { useMockDb } from "../../data/mock/store";
import { designAccess, type DesignAccess, type DesignKind } from "../../data/storeDesigns";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";

export function useDesignAccess(): DesignAccess & { plansFor: (kind: DesignKind, key: string) => string } {
  const { tenant } = useEntitlement();
  const plans = useMockDb(d => d.plans);
  const planVersions = useMockDb(d => d.planVersions);
  const platform = useMockDb(d => d.platform);
  const { bn } = useLocale();
  return useMemo(() => {
    const a = designAccess({ plans, planVersions, platform }, tenant);
    const plansFor = (kind: DesignKind, key: string) => plans.filter(p => a.rule(kind, key).planIds.includes(p.id) && p.visibility === "public").sort((x, y) => x.sort - y.sort).map(p => (bn ? p.nameBn : p.nameEn)).join(", ");
    return { ...a, plansFor };
  }, [plans, planVersions, platform, tenant, bn]);
}

/** Small badge on a design card: locked by plan, new or popular. */
export function DesignBadge({ locked, badge, hidden }: { locked: boolean; badge?: string; hidden?: boolean }) {
  const { tr } = useLocale();
  if (hidden) return <span className="rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10.5px] font-semibold text-neutral-600">{tr("Retired", "বন্ধ")}</span>;
  if (locked) return <span className="inline-flex items-center gap-1 rounded-full bg-black px-1.5 py-0.5 text-[10.5px] font-semibold text-white"><Icon name="lock" size={10} />{tr("Upgrade", "আপগ্রেড")}</span>;
  if (badge === "new") return <span className="rounded-full bg-cyan-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-cyan-800">{tr("New", "নতুন")}</span>;
  if (badge === "popular") return <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10.5px] font-semibold">{tr("Popular", "জনপ্রিয়")}</span>;
  return null;
}
