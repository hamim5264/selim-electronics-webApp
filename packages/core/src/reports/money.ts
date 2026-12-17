// Reports from the bank, wallet and cash accounts: other income and loans.
import { incomeLabel } from "../accounts.ts";
import type { Facts } from "./facts.ts";
import { sumBy, type ReportOut } from "./kit.ts";

export function otherIncome({ rows }: Facts["other-income"]): ReportOut {
  const total = sumBy(rows, (r) => r.amount), by = new Map<string, number>();
  for (const r of rows) by.set(r.category, (by.get(r.category) ?? 0) + r.amount);
  return {
    kpis: [{ en: "Other income", bn: "অন্য আয়", value: total, kind: "money", tone: "success" }, { en: "Entries", bn: "এন্ট্রি", value: rows.length, kind: "num" }],
    chart: { kind: "bar", money: true, points: [...by].sort((a, b) => b[1] - a[1]).map(([c, value]) => ({ label: incomeLabel(c), value })) },
    cols: [{ en: "When", bn: "সময়", kind: "datetime" }, { en: "Number", bn: "নম্বর" }, { en: "Category", bn: "ক্যাটাগরি" }, { en: "Account", bn: "হিসাব" }, { en: "Note", bn: "নোট" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }],
    rows: rows.map((r) => [r.at, r.number, incomeLabel(r.category), r.account, r.note, r.amount]), totals: ["Total", null, null, null, null, total],
    note: { en: "Money the shop earned outside sales. It is part of net profit. The owner's own money and loans are not income.", bn: "বিক্রির বাইরের আয়। এটি নিট লাভে ধরা হয়। মালিকের টাকা ও ঋণ আয় নয়।" },
  };
}

export function loans({ rows }: Facts["loans"]): ReportOut {
  const of = (d: "taken" | "given") => sumBy(rows.filter((r) => r.direction === d), (r) => r.left);
  return {
    kpis: [{ en: "You still owe", bn: "আপনার দেনা", value: of("taken"), kind: "money", tone: "danger" }, { en: "Still owed to you", bn: "আপনার পাওনা", value: of("given"), kind: "money" }, { en: "Loans", bn: "ঋণ", value: rows.length, kind: "num" }],
    cols: [{ en: "Number", bn: "নম্বর" }, { en: "With", bn: "কার সাথে" }, { en: "Kind", bn: "ধরন" }, { en: "Since", bn: "শুরু", kind: "date" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }, { en: "Paid back", bn: "শোধ", kind: "money" }, { en: "Left", bn: "বাকি", kind: "money" }, { en: "Last entry", bn: "শেষ এন্ট্রি", kind: "date" }],
    rows: rows.map((r) => [r.number, r.party, r.direction === "taken" ? "Taken" : "Given", r.at, r.amount, r.back, r.left, r.last]),
    note: { en: "As of now. Interest and charges are expenses, so they aren't in these figures.", bn: "এই মুহূর্তের হিসাব। সুদ ও চার্জ খরচ, তাই এখানে নেই।" },
  };
}
