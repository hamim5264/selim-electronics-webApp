// Bangladesh time (UTC+6, no summer time), whatever the device's own zone is.
export const DHAKA_MS = 6 * 3_600_000;
export const DAY_MS = 86_400_000;
/** Day of week (0 = Sunday), hour and minute in Dhaka. */
export function dhakaParts(d: Date) {
  const x = new Date(d.getTime() + DHAKA_MS);
  return { day: x.getUTCDay(), hour: x.getUTCHours(), minute: x.getUTCMinutes() };
}
/** YYYY-MM-DD in Dhaka. */
export const dhakaDay = (d: Date) => new Date(d.getTime() + DHAKA_MS).toISOString().slice(0, 10);
/** YYYY-MM in Dhaka. */
export const dhakaMonth = (d: Date) => dhakaDay(d).slice(0, 7);
/** The first moment of this month in Dhaka. */
export const monthStart = (now: Date) => new Date(`${dhakaMonth(now)}-01T00:00:00+06:00`);
/**
 * When something written down for a past day happened: noon of that day, or now when it is today. Null when the day
 * is not a date or still to come.
 */
export function entryTime(day: string | undefined | null, now: Date): Date | null {
  if (!day || day === dhakaDay(now)) return now;
  const at = new Date(`${day}T12:00:00+06:00`);
  return Number.isNaN(at.getTime()) || at.getTime() > now.getTime() ? null : at;
}
