// Condition grades and the printed paper of goods bought from people.
import type { GRADES, UsedView } from "@devengine/contracts/used-goods";
import type { ShopSettings } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { PrintDoc, docShop } from "../inventory/shared";
import { methodLabel } from "../money/shared";
import { printNode } from "../print";

export type Grade = (typeof GRADES)[number];
export const GRADE: Record<Grade, [string, string]> = { A: ["Like new", "নতুনের মতো"], B: ["Good", "ভালো"], C: ["Used, with marks", "ব্যবহৃত, দাগ আছে"], D: ["Has a problem", "সমস্যা আছে"] };
export const local = (phone: string) => phone.replace("+880", "0");

/** The purchase paper: who sold what for how much, their statement, and lines to sign. */
export function usePrintPaper() {
  const { tr, bn, money, date } = useLocale();
  return (u: UsedView, settings: ShopSettings) => printNode(
    <PrintDoc shop={docShop(settings, bn)} title={tr("Purchase of used goods", "পুরোনো পণ্য ক্রয়ের রসিদ")} subtitle={u.number}
      meta={[
        [tr("Date", "তারিখ"), date(u.at, true)], [tr("Seller", "বিক্রেতা"), u.seller.name], [tr("Mobile", "মোবাইল"), local(u.seller.phone)],
        ...(u.seller.nid ? [["NID", u.seller.nid]] as [string, string][] : []), ...(u.seller.address ? [[tr("Address", "ঠিকানা"), u.seller.address]] as [string, string][] : []),
        [tr("Paid by", "পরিশোধের মাধ্যম"), [methodLabel(u.method, bn), u.reference].filter(Boolean).join(", ")],
      ]}
      columns={[{ header: tr("Item", "পণ্য") }, { header: tr("Serial / IMEI", "সিরিয়াল / IMEI") }, { header: tr("Condition", "অবস্থা") }, { header: tr("Price", "দাম"), right: true }]}
      rows={[[u.productName, u.serial ?? "—", [`${u.grade}: ${tr(...GRADE[u.grade])}`, u.condition].filter(Boolean).join(". "), u.price === null ? "—" : money(u.price)]]}
      notes={tr("I am the owner of this item and I sold it of my own will. It isn't stolen, and nobody else has a claim on it. I received the full price.", "আমি এই পণ্যের মালিক এবং নিজের ইচ্ছায় বিক্রি করলাম। এটি চুরির নয় এবং এতে অন্য কারো দাবি নেই। আমি সম্পূর্ণ দাম বুঝে পেয়েছি।") + (u.note ? ` ${u.note}` : "")}
      signatures={[tr("Seller", "বিক্রেতা"), tr("Witness", "সাক্ষী"), tr("For the shop", "দোকানের পক্ষে")]} />, "A4", "12mm");
}
