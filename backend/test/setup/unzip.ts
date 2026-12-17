import { inflateRawSync } from "node:zlib";
import { readXlsx } from "@devengine/core/xlsx";

/** The files of a ZIP, read from its index: name → bytes. */
export function unzipAll(zip: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>(), end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const size = zip.readUInt32LE(at + 20), name = zip.readUInt16LE(at + 28), from = zip.readUInt32LE(at + 42), start = from + 30 + zip.readUInt16LE(from + 26) + zip.readUInt16LE(from + 28);
    out.set(zip.subarray(at + 46, at + 46 + name).toString("utf8"), inflateRawSync(zip.subarray(start, start + size)));
    at += 46 + name + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return out;
}
/** An Excel file as its sheets. */
export const sheetsOf = (xlsx: Buffer) => Object.fromEntries(readXlsx(Object.fromEntries([...unzipAll(xlsx)].map(([k, v]) => [k, v.toString("utf8")]))).map((s) => [s.name, s.rows]));
