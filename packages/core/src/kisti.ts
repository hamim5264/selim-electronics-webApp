// Kisti (instalments): a schedule over money that is owed in the khata. The khata stays the only record of the debt;
// a plan only says when which part of it should come in. Shared by the web app and the backend. Pure: no I/O.

export const KISTI_EVERY = ["week", "month"] as const;
export type KistiEvery = (typeof KISTI_EVERY)[number];
export const MAX_KISTI = 60;

const DAY = 86_400_000;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => iso(ms(day) + n * DAY);
/** Whole days from `a` to `b`; negative when `b` is earlier. */
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
/** The same day `n` months later, or the month's last day: 31 January → 28 February → 31 March. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}
/** The first instalment is one step from today unless somebody picks another day. */
export const firstDue = (today: string, every: KistiEvery) => (every === "week" ? addDays(today, 7) : addMonths(today, 1));

export type KistiDue = { dueOn: string; amount: number };
/** Equal parts in whole taka; what doesn't divide is on the last one. Empty when there isn't 1 taka for each. */
export function schedule(p: { total: number; count: number; every: KistiEvery; first: string }): KistiDue[] {
  const part = Math.floor(p.total / p.count / 100) * 100;
  if (p.count < 1 || p.count > MAX_KISTI || part <= 0) return [];
  return Array.from({ length: p.count }, (_, i) => ({
    dueOn: p.every === "week" ? addDays(p.first, 7 * i) : addMonths(p.first, i),
    amount: i === p.count - 1 ? p.total - part * (p.count - 1) : part,
  }));
}

export type DueState = "paid" | "late" | "today" | "coming";
export type KistiState = {
  /** still to come in */ left: number;
  /** should have come in before today */ late: number;
  dueToday: number;
  /** the first instalment that isn't fully paid, and what is missing on it */ nextDue: string | null; nextAmount: number;
  /** whole days the oldest missing money is late */ daysLate: number;
  rows: (KistiDue & { paid: number; left: number; state: DueState })[];
};
/**
 * Where a plan stands today. Money pays the oldest instalment first, so paying early covers the next one. Goods that
 * came back (`returned`) make the plan shorter from its end: those instalments aren't asked for any more.
 */
export function kistiState(dues: KistiDue[], paid: number, returned: number, today: string): KistiState {
  const total = dues.reduce((s, d) => s + d.amount, 0);
  let cut = Math.min(total, Math.max(0, returned)), money = Math.max(0, paid);
  const rows = [...dues].sort((a, b) => a.dueOn.localeCompare(b.dueOn)).map((d) => ({ ...d, paid: 0, left: d.amount, state: "coming" as DueState }));
  for (const r of [...rows].reverse()) {
    const off = Math.min(cut, r.amount);
    r.amount -= off;
    cut -= off;
  }
  for (const r of rows) {
    r.paid = Math.min(money, r.amount);
    money -= r.paid;
    r.left = r.amount - r.paid;
    r.state = r.left <= 0 ? "paid" : r.dueOn < today ? "late" : r.dueOn === today ? "today" : "coming";
  }
  const sum = (state: DueState) => rows.filter((r) => r.state === state).reduce((s, r) => s + r.left, 0);
  const next = rows.find((r) => r.left > 0);
  return {
    left: rows.reduce((s, r) => s + r.left, 0), late: sum("late"), dueToday: sum("today"), nextDue: next?.dueOn ?? null, nextAmount: next?.left ?? 0,
    daysLate: next && next.dueOn < today ? daysBetween(next.dueOn, today) : 0, rows,
  };
}

export type KistiReminders = { enabled: boolean; /** days before an instalment is due; 0 = on the day */ beforeDays: number; /** again every N days while it is late; 0 = never */ lateEvery: number };
/** Whether the customer hears from the shop today. `about`/`on`: the instalment the last message was about, and its day. */
export function kistiRemind(s: KistiReminders, p: { nextDue: string | null; about: string | null; on: string | null }, today: string): "before" | "late" | null {
  if (!s.enabled || !p.nextDue || p.on === today) return null;
  const days = daysBetween(today, p.nextDue);
  if (days >= 0) return days <= s.beforeDays && p.about !== p.nextDue ? "before" : null;
  if (!s.lateEvery) return null;
  // A message before the due day doesn't count as one about being late.
  return !p.on || p.on <= p.nextDue || daysBetween(p.on, today) >= s.lateEvery ? "late" : null;
}

export const DEFAULT_KISTI = {
  remind: true, beforeDays: 1, lateEvery: 3,
  /** a charge for paying later may be added to a plan */ charge: true,
  template: "{shop}: your kisti of {amount} is due on {date}. Thank you.",
  templateLate: "{shop}: your kisti of {amount} was due on {date}. Please pay soon.",
};
