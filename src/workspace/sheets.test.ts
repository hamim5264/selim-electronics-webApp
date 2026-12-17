import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FileError, readTables, tablesToXlsx, xlsxBlob } from "./sheets";

const file = (b: BlobPart, name = "list.xlsx") => new File([b], name);
const problem = (f: File, max?: number) => readTables(f, max).then(() => null, (e: FileError) => e.problem);

describe("Excel files", () => {
  it("reads back what it saved: Bangla, money, names that look like formulas", async () => {
    const blob = tablesToXlsx([{ title: "Stock: all/branches", subtitle: "Today", columns: [{ header: "Name" }, { header: "Price", money: true }, { header: "Qty", align: "right" }], rows: [["=1+1", 119900, 3], ["বাল্ব & তার", 5050, 0]], totals: ["Total", 124950, 3] }]);
    const [s] = await readTables(file(blob));
    expect(s.rows).toEqual([["Stock: all/branches"], ["Today"], ["Name", "Price (BDT)", "Qty"], ["=1+1", "1199", "3"], ["বাল্ব & তার", "50.5", "0"], ["Total", "1249.5", "3"]].map(r => expect.arrayContaining(r)));
  });
  it("reads CSV, with a tab or a semicolon, and Excel's Unicode text", async () => {
    expect((await readTables(file("name;due\nKarim;৫০০\n", "a.csv")))[0].rows).toEqual([["name", "due"], ["Karim", "৫০০"]]);
    const wide = new Uint8Array([0xff, 0xfe, ...[..."name\tdue\nনাম\t5"].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
    expect((await readTables(file(wide, "a.txt")))[0].rows[1]).toEqual(["নাম", "5"]);
  });
  it("says what is wrong with a file it can't take", async () => {
    expect(await problem(file(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "old.xls"))).toBe("old");
    expect(await problem(file(zipSync({ "word/document.xml": strToU8("<a/>") }) as BlobPart))).toBe("unreadable");
    expect(await problem(file(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9])))).toBe("unreadable");
    expect(await problem(file("\n\n", "a.csv"))).toBe("empty");
    expect(await problem(file(xlsxBlob([{ name: "a", columns: [{ header: "x" }], rows: Array.from({ length: 20 }, (_, i) => [i]) }])), 10)).toBe("rows");
  });
  it("doesn't unpack a file that grows without end", async () => {
    const bomb = zipSync({ "xl/workbook.xml": strToU8("<workbook/>"), "xl/worksheets/sheet1.xml": new Uint8Array(61 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(await problem(file(bomb as BlobPart))).toBe("rows");
  });
});
