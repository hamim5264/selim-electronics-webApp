// Quantities in cartons and pieces: how a sold line reads, and an entry box that takes either. What comes out always
// counts pieces, so nothing after it has to know about cartons.
import { useState } from "react";
import { packText, splitPacks } from "@devengine/core/packs";
import { useLocale } from "../i18n";
import { useShop } from "../data/shop/store";
import type { LinePack, Product } from "../data/shop/types";
import { QtyInput, unitName } from "./kit";
import { packsOf } from "./pos/cartLines";

export type PackUnit = { id: string; name: string; factor: number };
/** The cartons of a product, named in the language on screen. */
export function usePackUnits(): (p: Product | undefined) => PackUnit[] {
  const { bn } = useLocale();
  const units = useShop(d => d.units);
  return p => packsOf(p).map(k => ({ id: k.unitId, name: unitName({ units }, k.unitId, bn), factor: k.factor }));
}

/** "2 Carton (48 pcs)" for a line sold by the carton; otherwise "48", or "48 pcs" when `piece` is wanted. */
export function useQtyText() {
  const { bn, num } = useLocale();
  const units = useShop(d => d.units);
  const n = (x: number) => num(x, Number.isInteger(x) ? undefined : 3);
  return (l: { qty: number; unitId?: string; pack?: Pick<LinePack, "name" | "nameBn" | "factor"> }, qty = l.qty) =>
    (l.pack ? packText(qty, { name: (bn && l.pack.nameBn) || l.pack.name, factor: l.pack.factor }, unitName({ units }, l.unitId ?? "", bn), x => n(Number(x))) : n(qty));
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
/**
 * `value` and `onChange` count pieces. With cartons to choose from, the box takes cartons plus loose pieces.
 * `start`: the unit to begin in.
 */
export function PackQtyInput({ value, onChange, units, piece, start = null, decimals = 0, min = 0, max, label, size = "sm" }: {
  value: number; onChange: (pieces: number) => void; units: PackUnit[]; piece: string; start?: string | null; decimals?: number; min?: number; max?: number; label?: string; size?: "sm" | "md";
}) {
  const { tr } = useLocale();
  const [unitId, setUnit] = useState<string | null>(start);
  const unit = units.find(u => u.id === unitId);
  const set = (pieces: number) => onChange(Math.max(min, max !== undefined ? Math.min(max, r3(pieces)) : r3(pieces)));
  if (!units.length) return <QtyInput size={size} value={value} min={min} max={max} decimals={decimals} onChange={onChange} label={label} />;
  const { packs, rest } = unit ? splitPacks(value, unit.factor) : { packs: 0, rest: value };
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {unit && <QtyInput size={size} value={packs} min={0} max={max === undefined ? undefined : Math.floor(r3(max) / unit.factor)} onChange={n => set(n * unit.factor + rest)} label={`${label ?? ""} ${unit.name}`.trim()} />}
      <select aria-label={tr("Unit", "একক")} value={unit?.id ?? ""} onChange={e => setUnit(e.target.value || null)} className={`${size === "sm" ? "h-8" : "h-10"} max-w-[130px] rounded-xl border border-neutral-200 bg-white px-2 text-[12.5px] font-semibold outline-none focus:border-black ${unit ? "" : "order-2"}`}>
        <option value="">{piece}</option>
        {units.map(u => <option key={u.id} value={u.id}>{u.name} ({u.factor})</option>)}
      </select>
      {unit && <span className="text-[12.5px] text-neutral-500">+</span>}
      <QtyInput size={size} value={rest} min={0} max={unit ? undefined : max} decimals={decimals} onChange={n => set(packs * (unit?.factor ?? 0) + n)} label={`${label ?? ""} ${piece}`.trim()} />
      {unit && <span className="text-[12px] text-neutral-500">{piece}</span>}
    </span>
  );
}
