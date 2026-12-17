// Out of stock at the till: the same medicine from other makers, the same strength first (pack.pharmacy).
import { mockNow } from "../../data/mock/store";
import { sellable } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { Product, ShopDb } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { ProductThumb } from "../../ui/Avatar";
import { Dialog } from "../../ui/Sheet";
import { productName } from "../kit";

const same = (a?: string, b?: string) => (a ?? "").trim().toLowerCase().replace(/\s+/g, " ") === (b ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/** In stock here with the same generic name. Strength and form decide the order; which one to give is the pharmacist's decision. */
export function alternativesOf(db: ShopDb, p: Product, branchId: string, now: Date): { p: Product; stock: number; sameStrength: boolean }[] {
  if (!p.medicine?.generic) return [];
  return db.products
    .filter(x => x.id !== p.id && !x.archivedAt && x.kind !== "variant_parent" && same(x.medicine?.generic, p.medicine!.generic))
    .map(x => ({ p: x, stock: sellable(db, x, branchId, now), sameStrength: same(x.medicine?.strength, p.medicine!.strength) && same(x.medicine?.form, p.medicine!.form) }))
    .filter(x => x.stock > 0)
    .sort((a, b) => Number(b.sameStrength) - Number(a.sameStrength) || a.p.price - b.p.price);
}

export function SameGeneric({ of, branchId, onClose, onPick }: { of: Product | null; branchId: string; onClose: () => void; onPick: (p: Product) => void }) {
  const { tr, bn, money, num } = useLocale();
  const db = useShop(d => d);
  if (!of) return null;
  const list = alternativesOf(db, of, branchId, mockNow());
  return (
    <Dialog open onClose={onClose} title={tr("Same generic", "একই জেনেরিক")} size="md">
      <p className="mb-3 text-[13px] text-neutral-600">{tr("{name} is out of stock. These have {g} too:", "{name} স্টকে নেই। এগুলোতেও {g} আছে:", { name: productName(db, of, bn), g: of.medicine?.generic ?? "" })}</p>
      {!list.length ? <p className="rounded-xl bg-neutral-50 p-6 text-center text-[13.5px] text-neutral-600">{tr("Nothing else with this generic is in stock here.", "এই জেনেরিকের অন্য কিছু এখানে স্টকে নেই।")}</p> : (
        <ul className="max-h-[56dvh] divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
          {list.map(x => (
            <li key={x.p.id}>
              <button onClick={() => onPick(x.p)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50">
                <ProductThumb src={x.p.img} name={x.p.nameEn} size={40} className="rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-black">{productName(db, x.p, bn)}</span>
                  <span className="block text-[12px] text-neutral-600">{[x.p.medicine?.strength, x.p.medicine?.form, x.p.medicine?.manufacturer].filter(Boolean).join(" · ")}</span>
                  {!x.sameStrength && <span className="block text-[12px] font-medium text-amber-700">{tr("Different strength or form", "ভিন্ন শক্তি বা ধরন")}</span>}
                </span>
                <span className="text-right"><span className="block text-[14px] font-semibold">{money(x.p.price)}</span><span className="block text-[12px] text-neutral-500">{tr("{n} in stock", "স্টকে {n}", { n: num(x.stock) })}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
