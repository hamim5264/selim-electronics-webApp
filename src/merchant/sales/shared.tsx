// Small pieces shared by the sales list, invoice detail and return flow.
import { useLocale } from "../../i18n";
import type { SaleStatus } from "../../data/shop/types";
import { StatusBadge, type Tone } from "../../ui/Display";
import { tenderLabel } from "./Receipt";

export const SALE_STATUS: Record<SaleStatus, { tone: Tone; en: string; bn: string }> = {
  completed: { tone: "success", en: "Completed", bn: "সম্পন্ন" },
  partially_returned: { tone: "warning", en: "Part returned", bn: "আংশিক ফেরত" },
  returned: { tone: "neutral", en: "Returned", bn: "ফেরত" },
  void: { tone: "danger", en: "Void", bn: "বাতিল" },
};

export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  const { tr } = useLocale();
  const s = SALE_STATUS[status];
  return <StatusBadge tone={s.tone}>{tr(s.en, s.bn)}</StatusBadge>;
}

export function TenderChip({ method }: { method: string }) {
  const { bn } = useLocale();
  return <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11.5px] font-semibold text-neutral-700">{tenderLabel(method, bn)}</span>;
}

export const PAY_TENDERS = ["cash", "bkash", "nagad", "card"] as const;
export const needsTrx = (m: string) => ["bkash", "nagad", "rocket", "upay", "card", "bangla_qr"].includes(m);
