// What to buy and how much, from how fast it sells. Pure: no I/O.
import { round3 } from "./stock.ts";

export const REORDER_WINDOWS = [30, 60, 90] as const;
export type ReorderFacts = {
  /** on the shelf now, and held for online orders */ onHand: number; reserved: number;
  /** still to arrive, drafts too */ onOrder: number;
  reorderLevel: number | null; decimals: number;
  /** days that count: the window, or fewer for a newer product */ days: number;
  /** per day of the window, oldest first, only days with a movement: net change, what came in, what was sold less returns. `n`: which day, 0 = the first */
  moves: { n: number; net: number; into: number; sold: number }[];
};
export type ReorderLine = { sold: number; daysOut: number; perDay: number; daysLeft: number | null; suggested: number };

/**
 * Sales per day, over the days there was something to sell: a product that was out of stock for half the month sells
 * twice as fast as its total says. A day counts as out of stock when it began with nothing and nothing came in.
 */
export function reorderLine(f: ReorderFacts, cover: number): ReorderLine {
  const sold = Math.max(0, round3(f.moves.reduce((s, m) => s + m.sold, 0)));
  // back from today's stock to what was there when each day began
  const by = new Map(f.moves.map(m => [m.n, m]));
  let stock = f.onHand, daysOut = 0;
  for (let n = f.days - 1; n >= 0; n--) {
    const m = by.get(n);
    if (m) stock = round3(stock - m.net);
    if (stock <= 0 && (m?.into ?? 0) <= 0 && (m?.sold ?? 0) <= 0) daysOut++;
  }
  const perDay = sold / Math.max(1, f.days - daysOut);
  const free = Math.max(0, round3(f.onHand - f.reserved));
  const want = Math.max(perDay * cover, f.reorderLevel ?? 0) - free - f.onOrder;
  const unit = 10 ** Math.max(0, Math.min(3, f.decimals));
  return { sold, daysOut, perDay: Math.round(perDay * 100) / 100, daysLeft: perDay > 0 ? Math.floor(free / perDay) : null, suggested: want > 1e-9 ? Math.ceil(want * unit - 1e-6) / unit : 0 };
}
