// What a dealer level asks for, in words.
import type { DealerProblem } from "@devengine/core/dealers";
import { useLocale } from "../../i18n";
import { productName, unitName } from "../kit";
import { useShop } from "../../data/shop/store";

export function useLevelText(): (x: DealerProblem) => string {
  const { tr, bn, money, num } = useLocale();
  const products = useShop(d => d.products), units = useShop(d => d.units);
  return x => {
    if (x.code === "min_order") return tr("This level buys for at least {min} at a time: {have} now.", "এই লেভেলে একবারে কমপক্ষে {min} কিনতে হয়: এখন {have}।", { min: money(x.min), have: money(x.have) });
    const p = products.find(y => y.id === x.productId);
    const q = (n: number) => num(n, Number.isInteger(n) ? undefined : 3);
    const vars = { name: productName({ products }, p, bn), min: q(x.min), step: q(x.step ?? 0), next: q(x.next), have: q(x.have), unit: p ? unitName({ units }, p.unitId, bn) : "" };
    return x.code === "min_qty"
      ? tr("{name}: at least {min} {unit} for this level ({have} now).", "{name}: এই লেভেলে কমপক্ষে {min} {unit} (এখন {have})।", vars)
      : tr("{name}: {min}, then {step} at a time. Next is {next} {unit}.", "{name}: {min}, তারপর {step} করে। পরেরটি {next} {unit}।", vars);
  };
}
