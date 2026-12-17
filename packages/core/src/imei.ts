// IMEI and serial numbers. Pure: no I/O.

/** How a serial is stored and compared: no spaces around or inside. */
export const cleanSerial = (s: string) => s.replace(/\s+/g, "").trim();

/** The check digit of a 15-digit IMEI (Luhn). */
export function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return digits.length > 0 && sum % 10 === 0;
}

export type ImeiProblem = "length" | "check";
/**
 * Something that looks like an IMEI but can't be one. Null for a good IMEI and for anything that isn't meant to be one
 * (a laptop's serial has letters). Only ever a warning: the number on the device is what counts.
 */
export function imeiProblem(serial: string): ImeiProblem | null {
  const s = cleanSerial(serial).replace(/-/g, "");
  if (!/^\d{14,17}$/.test(s)) return null;
  if (s.length === 16) return null; // IMEISV: the last two digits are the software version, so it has no check digit
  if (s.length !== 15) return "length";
  return luhnOk(s) ? null : "check";
}
