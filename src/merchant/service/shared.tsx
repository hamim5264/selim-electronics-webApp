// Names and small pieces shared by the service desk's screens.
import type { JobTechnician } from "@devengine/contracts/service";
import type { ClaimResult, JobKind, JobStatus } from "@devengine/core/service";
import { useServerRecord } from "../../data/shop/serverList";
import { useLocale } from "../../i18n";
import { StatusBadge, type Tone } from "../../ui/Display";

export const KIND: Record<JobKind, [string, string]> = { claim: ["Warranty claim", "ওয়ারেন্টি ক্লেইম"], repair: ["Repair", "মেরামত"] };
export const STATUS: Record<JobStatus, [string, string, Tone]> = {
  received: ["Received", "জমা নেওয়া", "neutral"], checking: ["Checking", "দেখা হচ্ছে", "brand"], waiting_parts: ["Waiting for parts", "পার্টসের অপেক্ষায়", "warning"],
  with_supplier: ["With the supplier", "সাপ্লায়ারের কাছে", "warning"], at_brand: ["At the brand's service centre", "ব্র্যান্ডের সার্ভিস সেন্টারে", "warning"], ready: ["Ready", "তৈরি", "success"],
  not_repairable: ["Can't be repaired", "ঠিক করা যায়নি", "danger"], delivered: ["Handed over", "হস্তান্তর হয়েছে", "dark"], cancelled: ["Cancelled", "বাতিল", "neutral"],
};
export const RESULT: Record<ClaimResult, [string, string]> = { repaired: ["Repaired", "ঠিক করা হয়েছে"], replaced: ["Replaced with another piece", "বদলে দেওয়া হয়েছে"], money_back: ["Money given back", "টাকা ফেরত"], refused: ["Refused", "ক্লেইম গ্রহণ হয়নি"] };

export function JobBadge({ status, late }: { status: JobStatus; late?: boolean }) {
  const { tr } = useLocale();
  const [en, bn, tone] = STATUS[status];
  return <span className="inline-flex flex-wrap items-center gap-1.5"><StatusBadge tone={tone}>{tr(en, bn)}</StatusBadge>{late && <StatusBadge tone="danger">{tr("Late", "দেরি")}</StatusBadge>}</span>;
}
/** Who can be given a job. Empty until it is loaded. */
export const useTechnicians = (): JobTechnician[] => useServerRecord<JobTechnician[]>("/service/technicians").data ?? [];
export const localPhone = (p: string) => p.replace("+880", "0");
