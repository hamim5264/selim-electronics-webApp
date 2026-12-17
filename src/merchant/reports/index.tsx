// Reports (docs/phase-D §6): the catalogue, one frame for every report, and the VAT centre.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { REPORT_GROUPS, REPORTS, reportByKey, type ReportDef } from "../../data/shop/reports";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Button from "../../ui/Button";
import { Page, PlanNote, SearchBox, useMerchantNav } from "../kit";
import ReportFrame from "./ReportFrame";
import { useCan } from "../access";
import { NoAccess } from "../settings";
import { inMenu } from "@devengine/core/menu";
import { useShop } from "../../data/shop/store";
import VatCentre from "./VatCentre";

/** Profit reports, and the VAT books that show what goods cost, need "see profit and cost" on the member's role (docs/phase-G §5.1). */
const needsProfit = (r: ReportDef | undefined) => !!r?.permission;

export default function ReportsModule({ sub }: { sub: string[] }) {
  const can = useCan();
  if (sub[0] === "vat") return <VatCentre />;
  if (sub[0]) return needsProfit(reportByKey(sub[0])) && !can("reports.profit.view") ? <NoAccess /> : <ReportFrame def={reportByKey(sub[0])} />;
  return <ReportCatalogue />;
}

function ReportCatalogue() {
  const { tr, bn } = useLocale();
  const { can, plansWith } = useEntitlement();
  const { go } = useMerchantNav();
  const [q, setQ] = useState("");
  const seeProfit = useCan()("reports.profit.view");
  const match = (r: ReportDef) => (seeProfit || !needsProfit(r)) && (!q.trim() || `${r.en} ${r.bn} ${r.descEn}`.toLowerCase().includes(q.trim().toLowerCase()));
  const open = (r: ReportDef) => go(`reports/${r.key}`);
  const showVat = inMenu(useShop(d => d.settings.menu), "vat");
  const anyVat = can("reports.vat_mushak");
  return (
    <Page title={tr("Reports", "রিপোর্ট")} subtitle={tr("Every report reads the same ledger your sales, stock and khata write to", "বিক্রি, স্টক ও খাতার একই হিসাব থেকে প্রতিটি রিপোর্ট")}
      actions={showVat && <Button variant="secondary" icon="receipt" onClick={() => go("reports/vat")}>{tr("VAT centre", "ভ্যাট কেন্দ্র")}</Button>}>
      <div className="max-w-md"><SearchBox value={q} onChange={setQ} placeholder={tr("Find a report", "রিপোর্ট খুঁজুন")} /></div>
      {!can("reports.advanced") && <UpgradeCard compact feature="reports.advanced" onUpgrade={() => go("billing")} />}
      {REPORT_GROUPS.map(g => {
        const list = REPORTS.filter(r => r.group === g.key && match(r) && (showVat || g.key !== "vat"));
        if (!list.length) return null;
        return (
          <section key={g.key} className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-[15px] font-bold">{bn ? g.bn : g.en}
              {g.key === "vat" && !anyVat && <PlanNote>{tr("Registers need ", "রেজিস্টারের জন্য ")}{plansWith("reports.vat_mushak").join(", ") || "—"}</PlanNote>}
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 min-[1500px]:grid-cols-4">
              {list.map(r => {
                const locked = !can(r.feature);
                return (
                  <button key={r.key} type="button" onClick={() => open(r)}
                    className={`group flex items-start gap-3 rounded-2xl border bg-white p-3.5 text-left transition ${locked ? "border-neutral-200 opacity-70 hover:opacity-100" : "border-neutral-200 hover:border-black"}`}>
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${locked ? "bg-neutral-100 text-neutral-400" : "bg-black text-white"}`}><Icon name={locked ? "lock" : r.icon} size={18} /></span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold leading-snug">{bn ? r.bn : r.en}</span>
                      <span className="mt-0.5 block text-[12.5px] leading-snug text-neutral-500">{bn ? r.descBn : r.descEn}</span>
                      {locked && <span className="mt-1.5 block text-[11.5px] font-semibold text-neutral-500">{tr("On ", "যে প্ল্যানে আছে: ")}{plansWith(r.feature).join(", ")}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </Page>
  );
}
