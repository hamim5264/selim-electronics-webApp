import { AppError } from "../errors/app-error.js";

/** The version an edit started from: `If-Match: 3` (or `"3"`). */
export function versionFrom(header: string | undefined): number {
  const m = /^"?(\d{1,9})"?$/.exec(header?.trim() ?? "");
  if (!m) throw new AppError("validation_failed", "Send the version you edited in If-Match.", [{ path: "If-Match", message: "required" }]);
  return Number(m[1]);
}
