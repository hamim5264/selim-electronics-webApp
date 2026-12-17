import { crc32, createDeflateRaw } from "node:zlib";

type Entry = { name: Buffer; crc: number; raw: number; packed: Buffer };

/** A ZIP file made piece by piece. Only the packed bytes are held, so a big table costs little memory. Up to 4 GB. */
export class Zip {
  private readonly entries: Entry[] = [];

  async add(name: string, parts: AsyncIterable<string | Buffer> | Iterable<string | Buffer>): Promise<void> {
    const deflate = createDeflateRaw(), out: Buffer[] = [];
    const done = new Promise<void>((resolve, reject) => deflate.on("data", (b: Buffer) => out.push(b)).on("end", resolve).on("error", reject));
    let crc = 0, raw = 0;
    for await (const p of parts) {
      const b = typeof p === "string" ? Buffer.from(p, "utf8") : p;
      crc = crc32(b, crc);
      raw += b.length;
      if (!deflate.write(b)) await new Promise((r) => deflate.once("drain", r));
    }
    deflate.end();
    await done;
    this.entries.push({ name: Buffer.from(name, "utf8"), crc, raw, packed: Buffer.concat(out) });
  }

  end(at = new Date()): Buffer {
    const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1), date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
    const files: Buffer[] = [], index: Buffer[] = [];
    let offset = 0;
    for (const e of this.entries) {
      // What both headers share: version 2.0, UTF-8 names (bit 11), deflate, time, date, crc, sizes, name length.
      const common = Buffer.alloc(26);
      common.writeUInt16LE(20, 0); common.writeUInt16LE(0x0800, 2); common.writeUInt16LE(8, 4); common.writeUInt16LE(time, 6); common.writeUInt16LE(date, 8);
      common.writeUInt32LE(e.crc, 10); common.writeUInt32LE(e.packed.length, 14); common.writeUInt32LE(e.raw, 18); common.writeUInt16LE(e.name.length, 22);
      const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, e.name, e.packed]);
      const tail = Buffer.alloc(14);
      tail.writeUInt32LE(offset, 10);
      index.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, e.name]));
      files.push(local);
      offset += local.length;
    }
    const dir = Buffer.concat(index), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(this.entries.length, 8); end.writeUInt16LE(this.entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...files, dir, end]);
  }
}
