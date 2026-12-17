import { describe, expect, it } from "vitest";
import { columnLetters, readXlsx, sheetNames, TooBigSheet, xlsxParts, xlsxWants } from "./xlsx.ts";

describe("Excel files", () => {
  it("reads back what it writes: Bangla, money as taka, dates as Dhaka days", () => {
    const parts = xlsxParts([{
      name: "গ্রাহক/Dues", columns: [{ header: "নাম" }, { header: "Due", kind: "money" }, { header: "Since", kind: "date" }, { header: "Qty", kind: "number" }],
      rows: [["রহিম & সন্স <b>", 125050, "2026-12-15T20:00:00.000Z", 2.5], ["=HYPERLINK(\"http://x\")", null, "", 0]], totals: ["Total", 125050],
    }]);
    const [s] = readXlsx(parts);
    expect(s.name).toBe("গ্রাহক Dues");
    expect(s.rows).toEqual([["নাম", "Due", "Since", "Qty"], ["রহিম & সন্স <b>", "1250.5", "2026-12-16", "2.5"], ["=HYPERLINK(\"http://x\")", "", "", "0"], ["Total", "1250.5"]]);
    // a formula can't run: there isn't one in the file, only text
    expect(parts["xl/worksheets/sheet1.xml"]).not.toContain("<f");
    expect(parts["xl/worksheets/sheet1.xml"]).toContain("t=\"inlineStr\"");
  });
  it("reads what Excel itself saves: shared strings, pieces of text, gaps, formulas by their value, a prefix on every tag", () => {
    const rels = `<Relationships><Relationship Id="rId9" Target="worksheets/sheet7.xml" Type="x"/></Relationships>`;
    const [s] = readXlsx({
      "xl/workbook.xml": `<x:workbook xmlns:x="a"><x:sheets><x:sheet name="Sheet &amp; 1" sheetId="1" r:id="rId9"/></x:sheets></x:workbook>`, "xl/_rels/workbook.xml.rels": rels,
      "xl/sharedStrings.xml": `<x:sst><x:si><x:t>Name</x:t></x:si><x:si><x:r><x:t>Ka</x:t></x:r><x:r><x:t xml:space="preserve">rim </x:t></x:r><x:rPh sb="0"><x:t>no</x:t></x:rPh></x:si></x:sst>`,
      "xl/styles.xml": `<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
      "xl/worksheets/sheet7.xml": `<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1" t="str"><x:f>A1</x:f><x:v>Due</x:v></x:c></x:row><x:row r="2"/><x:row r="3"><x:c r="A3" t="s"><x:v>1</x:v></x:c><x:c r="B3" s="1"><x:v>46007</x:v></x:c><x:c r="C3"><x:v>8941100500123</x:v></x:c><x:c r="D3"><x:v>0.30000000000000004</x:v></x:c><x:c r="E3" t="e"><x:v>#REF!</x:v></x:c></x:row></x:sheetData></x:worksheet>`,
    });
    expect(s).toEqual({ name: "Sheet & 1", rows: [["Name", "", "Due"], ["Karim", "2025-12-16", "8941100500123", "0.3"]] });
  });
  it("refuses a sheet that is too long or too wide, and something that isn't a workbook", () => {
    const parts = xlsxParts([{ name: "a", columns: [{ header: "a" }], rows: Array.from({ length: 5 }, (_, i) => [i]) }]);
    expect(() => readXlsx(parts, { maxRows: 5, maxCols: 5 })).toThrow(TooBigSheet);
    expect(() => readXlsx(xlsxParts([{ name: "a", columns: [{ header: "a" }, { header: "b" }], rows: [] }]), { maxRows: 5, maxCols: 1 })).toThrow(TooBigSheet);
    expect(() => readXlsx({})).toThrow();
  });
  it("names columns and sheets as Excel wants them, and unpacks only what it reads", () => {
    expect([0, 25, 26, 701, 702].map(columnLetters)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
    expect(sheetNames(["Sales", "sales", "", "a".repeat(40)])).toEqual(["Sales", "sales 2", "Sheet 3", "a".repeat(31)]);
    expect(["xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/vbaProject.bin", "xl/media/a.png", "xl/externalLinks/externalLink1.xml"].map(xlsxWants)).toEqual([true, true, false, false, false]);
  });
});
