// Claims and repairs: from facts to figures, chart and table.
import type { Facts } from "./facts.ts";
import { sumBy, type ReportOut } from "./kit.ts";

const STATUS: [string, string, string][] = [
  ["received", "Received", "জমা"], ["checking", "Checking", "দেখা হচ্ছে"], ["waiting_parts", "Waiting for parts", "পার্টসের অপেক্ষায়"], ["with_supplier", "With the supplier", "সাপ্লায়ারের কাছে"], ["at_brand", "At the brand's centre", "ব্র্যান্ড সেন্টারে"],
  ["ready", "Ready", "তৈরি"], ["not_repairable", "Not repairable", "ঠিক হয়নি"], ["delivered", "Handed over", "হস্তান্তর"], ["cancelled", "Cancelled", "বাতিল"],
];
/** Jobs that came in during the period by where they are now, and what each technician handed over and brought in. */
export function serviceJobs({ status, rows: list }: Facts["service-jobs"]): ReportOut {
  const rows = [...list].sort((a, b) => b.service + b.parts - (a.service + a.parts) || b.delivered - a.delivered), n = (k: string) => status[k] ?? 0, all = Object.values(status).reduce((s, x) => s + x, 0), service = sumBy(rows, (r) => r.service), parts = sumBy(rows, (r) => r.parts);
  return {
    kpis: [{ en: "Jobs taken in", bn: "জমা নেওয়া কাজ", value: all, kind: "num" }, { en: "Still open", bn: "চলমান", value: all - n("delivered") - n("cancelled"), kind: "num" }, { en: "Service charges", bn: "সার্ভিস চার্জ", value: service, kind: "money", tone: "success" }, { en: "Parts billed", bn: "পার্টস বিল", value: parts, kind: "money" }],
    chart: { kind: "bar", money: false, points: STATUS.filter(([k]) => n(k)).map(([k, label]) => ({ label, value: n(k) })) },
    cols: [{ en: "Technician", bn: "টেকনিশিয়ান" }, { en: "Open now", bn: "হাতে আছে", kind: "num" }, { en: "Handed over", bn: "হস্তান্তর", kind: "num" }, { en: "Service charges", bn: "সার্ভিস চার্জ", kind: "money" }, { en: "Parts", bn: "পার্টস", kind: "money" }],
    rows: rows.map((r) => [r.name || "Nobody yet", r.open, r.delivered, r.service, r.parts]), totals: ["Total", sumBy(rows, (r) => r.open), sumBy(rows, (r) => r.delivered), service, parts],
  };
}
