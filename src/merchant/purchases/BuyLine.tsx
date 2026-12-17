// Buying by the carton: quantity and cost of one line in the unit the supplier bills. qty and cost always count
// pieces; `pack` keeps the bill as it is, so 1 carton for ৳100 stays ৳100 whatever a piece comes to.
import { buyAmount, packToBase, pieceCost, splitPacks } from "@devengine/core/packs";
import { roundHalfUp } from "@devengine/core/posMath";
import type { Product, ShopDb } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { QtyInput, unitName } from "../kit";
import { TakaInput } from "../inventory/shared";
import { packsOf } from "../pos/cartLines";
import { useShop } from "../../data/shop/store";

export type BuyRow = { qty: number; cost: number; pack?: { unitId: string; factor: number; qty: number; cost: number } };
export const rowAmount = (l: BuyRow) => Math.round(buyAmount(l));
const inPacks = (unitId: string, factor: number, qty: number, cost: number): BuyRow => ({ qty: packToBase(factor, qty), cost: pieceCost(cost, factor), pack: { unitId, factor, qty, cost } });

/** Other unit, same goods where it fits: 48 pieces are 2 cartons. The cost of a carton starts as factor × the piece's. */
export function inUnit(l: BuyRow, p: Product, unitId: string | null): BuyRow {
  if (!unitId) return { qty: l.qty, cost: l.cost, pack: undefined };
  const factor = packsOf(p).find(x => x.unitId === unitId)?.factor;
  if (!factor) return l;
  const { packs, rest } = splitPacks(l.qty, factor);
  return inPacks(unitId, factor, rest || !packs ? packs + 1 : packs, roundHalfUp(l.cost * factor));
}
/** A new line: in the unit marked for buying, else in pieces. */
export function firstRow(p: Product, pieces: number): BuyRow {
  const row: BuyRow = { qty: pieces, cost: p.cost };
  const unit = packsOf(p).find(x => x.buyDefault);
  return unit ? inUnit(row, p, unit.unitId) : row;
}
/** What is still to come of an order's line: in cartons while whole ones are left. */
export function leftOf(l: { qty: number; receivedQty: number; cost: number; pack?: { unitId: string; factor?: number; cost: number } }): BuyRow {
  const qty = Math.round((l.qty - l.receivedQty) * 1000) / 1000, f = l.pack?.factor;
  if (!l.pack || !f) return { qty, cost: l.cost };
  const { packs, rest } = splitPacks(qty, f);
  return rest ? { qty, cost: l.cost } : inPacks(l.pack.unitId, f, packs, l.pack.cost);
}
/** As the server takes it. */
export const buyBody = (l: BuyRow) => ({ qty: l.qty, cost: l.cost, pack: l.pack && { unitId: l.pack.unitId, qty: l.pack.qty, cost: l.pack.cost } });
/** A saved line for reading: "2 × ৳1,100" of a carton comes from the bill, not from pieces. */
export const savedAmount = (l: { qty: number; cost: number; pack?: { qty: number; cost: number } }) => Math.round(buyAmount(l));
export const unitOf = (db: Pick<ShopDb, "units">, l: { pack?: { unitId: string; name?: string } }, bn: boolean) => (l.pack ? unitName(db, l.pack.unitId, bn) || l.pack.name || "" : "");

export function BuyFields({ row, product: p, max, onChange }: { row: BuyRow; product: Product; /** pieces */ max?: number; onChange: (r: BuyRow) => void }) {
  const { tr, bn, money, num } = useLocale();
  const units = useShop(d => d.units);
  const packs = packsOf(p), k = row.pack;
  const dec = (id: string) => units.find(u => u.id === id)?.decimals ?? 0;
  return (
    <>
      {k ? <QtyInput value={k.qty} min={0} max={max === undefined ? undefined : Math.floor((max / k.factor) * 1000) / 1000} decimals={dec(k.unitId)} onChange={n => onChange(inPacks(k.unitId, k.factor, n, k.cost))} label={tr("Quantity", "পরিমাণ")} />
        : <QtyInput value={row.qty} min={0} max={max} decimals={dec(p.unitId)} onChange={n => onChange({ ...row, qty: n })} label={tr("Quantity", "পরিমাণ")} />}
      {packs.length > 0 && (
        <select aria-label={tr("Unit", "একক")} value={k?.unitId ?? ""} onChange={e => onChange(inUnit(row, p, e.target.value || null))} className="h-10 max-w-[140px] rounded-xl border border-neutral-200 bg-white px-2 text-[13px] font-semibold outline-none focus:border-black">
          <option value="">{unitName({ units }, p.unitId, bn)}</option>
          {packs.filter(x => max === undefined || x.factor <= max).map(x => <option key={x.unitId} value={x.unitId}>{unitName({ units }, x.unitId, bn)} ({num(x.factor)})</option>)}
        </select>
      )}
      <TakaInput paisa={k ? k.cost : row.cost} onChange={c => onChange(k ? inPacks(k.unitId, k.factor, k.qty, c) : { ...row, cost: c })} label={k ? tr("Cost of one {unit}", "এক {unit}-এর খরচ", { unit: unitName({ units }, k.unitId, bn) }) : tr("Unit cost", "একক খরচ")} className="w-32" />
      {k && <span className="text-[12px] text-neutral-500">= {num(row.qty, Number.isInteger(row.qty) ? undefined : 3)} {unitName({ units }, p.unitId, bn)}, {tr("{c} each", "প্রতিটি {c}", { c: money(row.cost) })}</span>}
    </>
  );
}
