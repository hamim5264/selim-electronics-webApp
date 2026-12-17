// Ways from a sale or a customer to their kisti plans, warranty claims and repairs. Each shows only with its feature and permission.
import type { KistiPage } from "@devengine/contracts/kisti";
import type { JobPage } from "@devengine/contracts/service";
import { shopConnected } from "../../data/shop/connected";
import { useServerList, withQuery } from "../../data/shop/serverList";
import { useShop } from "../../data/shop/store";
import { serialsOut } from "../../data/shop/useSales";
import type { Sale, SaleLine } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useCan } from "../access";
import { Card, useMerchantNav } from "../kit";
import { PlanBadge } from "../kisti/shared";
import { JobBadge, KIND } from "./shared";

/** May this sale become a kisti plan? The server says the final word when the form opens. */
export function useKistiFor() {
  const can = useCan(), { can: plan } = useEntitlement();
  return (s: Sale | null | undefined) => !!s && shopConnected && !s.pending && s.status !== "void" && !!s.customerId && s.payments.some(p => p.method === "khata" && p.amount > 0) && plan("sales.installments") && can("installments.create", { write: true });
}

/** Claim and repair of one line of a sale: of the piece itself when it has a serial. */
export function LineJobs({ sale, line, index }: { sale: Sale; line: SaleLine; index: number }) {
  const { tr } = useLocale(), { go } = useMerchantNav(), can = useCan(), { can: plan } = useEntitlement(), db = useShop(d => d);
  const p = db.products.find(x => x.id === line.productId), out = serialsOut(db, sale, line), serial = (line.serialIds?.length ?? 0) > 0;
  if (!shopConnected || sale.pending || sale.status === "void" || !can("service.create", { write: true }) || p?.kind === "service" || (serial ? !out.length : line.qty <= (line.returnedQty ?? 0))) return null;
  const at = (kind: "claim" | "repair", id?: string) => go(`service/new/${kind}/${id ? `serial/${id}` : `sale/${sale.id}/${index}`}`);
  return (
    <div className="mt-1.5 space-y-1.5">
      {(serial ? out : [null]).map(s => (
        <div key={s?.id ?? "line"} className="flex flex-wrap items-center gap-2">
          {out.length > 1 && s && <span className="font-mono text-[11.5px] text-neutral-500">{s.serial}</span>}
          {plan("service.warranty") && <Button size="sm" variant="secondary" icon="shield" onClick={() => at("claim", s?.id)}>{tr(...KIND.claim)}</Button>}
          {plan("service.repairs") && <Button size="sm" variant="secondary" icon="settings" onClick={() => at("repair", s?.id)}>{tr(...KIND.repair)}</Button>}
        </div>
      ))}
    </div>
  );
}

/** On the customer's page: their running kisti plans, their devices here for service, and a new job. */
export function CustomerWork({ customerId }: { customerId: string }) {
  const { tr, money } = useLocale(), { go } = useMerchantNav(), can = useCan(), { can: plan } = useEntitlement();
  const kisti = shopConnected && plan("sales.installments") && can("installments.view"), jobs = shopConnected && (plan("service.repairs") || plan("service.warranty")) && can("service.view");
  const plans = useServerList<KistiPage>(kisti ? withQuery("/kisti", { tab: "running", customerId, limit: 20 }) : null), work = useServerList<JobPage>(jobs ? withQuery("/service/jobs", { customerId, limit: 5 }) : null);
  const makes = jobs && can("service.create", { write: true });
  const failed = plans.error || work.error;
  if (!plans.rows?.length && !work.rows?.length && !makes && !failed) return null;
  const row = "flex w-full items-center justify-between gap-3 py-2.5 text-left text-[13.5px] hover:text-black";
  return (
    <Card title={kisti && jobs ? tr("Kisti and service", "কিস্তি ও সার্ভিস") : kisti ? tr("Kisti", "কিস্তি") : tr("Service", "সার্ভিস")}
      actions={makes && <Button size="sm" variant="secondary" icon="plus" onClick={() => go(`service/new/${plan("service.repairs") ? "repair" : "claim"}/customer/${customerId}`)}>{tr("New job", "নতুন কাজ")}</Button>}>
      {failed && <p role="alert" className="text-[13px] text-red-600">{failed}</p>}
      <div className="divide-y divide-neutral-100">
        {plans.rows?.map(k => <button key={k.id} className={row} onClick={() => go(`kisti/${k.id}`)}><span className="min-w-0"><span className="block font-semibold text-black">{tr("Kisti", "কিস্তি")} {k.number}</span><span className="text-[12px] text-neutral-500">{tr("{a} left", "{a} বাকি", { a: money(k.left) })}</span></span><PlanBadge k={k} /></button>)}
        {work.rows?.map(j => <button key={j.id} className={row} onClick={() => go(`service/${j.id}`)}><span className="min-w-0"><span className="block truncate font-semibold text-black">{j.device}</span><span className="text-[12px] text-neutral-500">{tr(...KIND[j.kind])} · {j.number}</span></span><JobBadge status={j.status} late={j.late} /></button>)}
      </div>
      {!plans.rows?.length && !work.rows?.length && !failed && !plans.loading && !work.loading && <p className="text-[13px] text-neutral-500">{tr("No device was taken in for this customer yet.", "এই গ্রাহকের কোনো ডিভাইস এখনো নেওয়া হয়নি।")}</p>}
    </Card>
  );
}
