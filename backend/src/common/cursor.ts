import { AppError } from "./errors/app-error.js";

/**
 * "Where the last page ended" for lists that are newest first. Records made in the browser (sales, orders) have ids in
 * no order, so the time comes first and the id only breaks ties.
 */
export const timeCursor = (at: Date, id: string) => `${at.toISOString()}_${id}`;

export function readTimeCursor(c: string): { at: Date; id: string } {
  const m = /^(.+)_([0-9a-f-]{36})$/i.exec(c);
  const at = new Date(m?.[1] ?? "");
  if (!m || Number.isNaN(at.getTime())) throw new AppError("validation_failed", "Bad cursor.", [{ path: "cursor", message: "invalid" }]);
  return { at, id: m[2] };
}
