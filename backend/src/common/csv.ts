/** A text that starts like a formula would run when the file is opened in Excel. Numbers and phone numbers stay as they are. */
const guard = (v: string) => (/^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d.]+$/.test(v) ? `'${v}` : v);
const cell = (v: string | null) => { const s = guard(v ?? ""); return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
/** One line of a CSV file. The first line of a file starts with a mark, so Excel reads Bangla. */
export const csvLine = (xs: (string | null)[]) => `${xs.map(cell).join(",")}\r\n`;
