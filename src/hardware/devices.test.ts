// What sits on the counter: the scanner told apart from a person, text and label output, which printer is used, and the
// camera's barcode reader on a drawn barcode.
import { describe, expect, it } from "vitest";
import { code128Modules, ean13Modules } from "../merchant/products/barcode";
import type { PrinterProfile } from "../data/shop/types";
import { Once, greyReader } from "./camera";
import { PLAIN_DEVICE, readDevice, receiptPrinter } from "./device";
import { rawbtLink, samePrinter } from "./printing";
import { ditherPart, plainWord, withoutBangla, wordsToLines } from "./render";
import { ScanReader, bareCode, gapFor, giveCode, listen, readTest, type Key } from "./scanner";

const type = (text: string, gap: number, end?: string, start = 0): Key[] => [...text].map((key, i) => ({ key, at: start + i * gap })).concat(end ? [{ key: end, at: start + text.length * gap }] : []);
const feed = (r: ScanReader, keys: Key[]) => keys.map(k => r.key(k)).filter(Boolean);
const plain = PLAIN_DEVICE.scanner;

describe("scanner", () => {
  it("a burst with the end key is a scan; a person typing is not", () => {
    expect(feed(new ScanReader(plain), type("8901234567890", 8, "Enter"))).toEqual(["8901234567890"]);
    expect(feed(new ScanReader(plain), type("8901234567890", 140, "Enter"))).toEqual([]);
    expect(feed(new ScanReader(plain), type("123", 8, "Enter"))).toEqual([]); // too short
    expect(feed(new ScanReader(plain), type("aaaaaaaa", 30, "Enter").map(k => ({ ...k, repeat: k.key === "a" })))).toEqual([]); // a key held down
  });
  it("typed letters before a scan are left out of it", () => {
    expect(feed(new ScanReader(plain), [...type("ab", 200), ...type("12345678", 8, "Enter", 900)])).toEqual(["12345678"]);
  });
  it("follows the end key and speed of this device", () => {
    expect(feed(new ScanReader({ ...plain, endKey: "Tab" }), type("12345678", 8, "Tab"))).toEqual(["12345678"]);
    expect(feed(new ScanReader({ ...plain, endKey: "Tab" }), type("12345678", 8, "Enter"))).toEqual([]);
    expect(feed(new ScanReader({ ...plain, gapMs: 130 }), type("12345678", 100, "Enter"))).toEqual(["12345678"]);
    const none = new ScanReader({ ...plain, endKey: "none" });
    feed(none, type("12345678", 8));
    expect([none.idle(), none.idle()]).toEqual(["12345678", null]);
  });
  it("takes the scanner's own letters off", () => {
    expect(bareCode("]C112345~", { prefix: "]C1", suffix: "~" })).toBe("12345");
    expect(bareCode("12345", { prefix: "]C1", suffix: "~" })).toBe("12345");
  });
  it("one test scan sets the device; typing by hand doesn't", () => {
    const t = readTest(type("8901234567890", 60, "Tab"))!;
    expect(t).toMatchObject({ code: "8901234567890", endKey: "Tab", slowest: 60 });
    expect(gapFor(t)).toBe(84);
    expect(gapFor(readTest(type("12345678", 200, "Enter"))!)).toBeNull();
    expect(readTest(type("12", 5, "Enter"))).toBeNull();
    expect(readTest(type("12345678", 5))!.endKey).toBe("none");
  });
  it("a camera code goes to the screen that asked last", () => {
    const got: string[] = [];
    const a = listen({ current: c => got.push(`a${c}`) }), b = listen({ current: c => got.push(`b${c}`) });
    giveCode("1"); b(); giveCode("2"); a();
    expect([got, giveCode("3")]).toEqual([["b1", "a2"], false]);
  });
});

describe("which printer", () => {
  const profile = (id: string, registerId: string | null, more: Partial<PrinterProfile> = {}): PrinterProfile => ({ id, name: id, registerId, connection: "usb", paper: 58, bangla: "raster", autoCut: true, drawerKick: true, copies: 1, ...more });
  it("this device's own, then its counter's, then the shop's, then the print window", () => {
    const list = [profile("any", null, { paper: 80 }), profile("one", "r1")];
    expect(receiptPrinter({ printer: null }, list, "r1").paper).toBe(58);
    expect(receiptPrinter({ printer: null }, list, "r2").paper).toBe(80);
    expect(receiptPrinter({ printer: null }, [profile("one", "r1")], "r2").connection).toBe("dialog");
    expect(receiptPrinter({ printer: null }, [profile("x", null, { connection: "agent" })], null).connection).toBe("dialog");
    const own = { ...receiptPrinter({ printer: null }, [], null), connection: "bluetooth" as const };
    expect(receiptPrinter({ printer: own }, list, "r1")).toBe(own);
  });
  it("reads what an older version saved, and starts plain on rubbish", () => {
    expect(readDevice('{"autoPrint":true,"scanner":{"beep":true}}')).toMatchObject({ autoPrint: true, scanner: { beep: true, endKey: "Enter" }, labels: { connection: "dialog" } });
    expect(readDevice("not json")).toEqual(PLAIN_DEVICE);
    expect(readDevice("3")).toEqual(PLAIN_DEVICE);
  });
  it("knows the paired one again, also among two of a model", () => {
    const a = { name: "A", vendorId: 1, productId: 2, serialNumber: "x" };
    expect([samePrinter(a, a), samePrinter(a, { ...a, serialNumber: "y" }), samePrinter(a, { ...a, serialNumber: undefined }), samePrinter(undefined, a)]).toEqual([true, false, true, false]);
  });
  it("hands bytes to the RawBT app", () => expect(rawbtLink(Uint8Array.from([0x1b, 0x40]))).toBe("intent:base64,G0A=#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;"));
});

describe("text-only receipts", () => {
  it("puts words on the columns they have on screen", () => {
    const lines = wordsToLines([{ x: 0, y: 0, text: "Total" }, { x: 260, y: 1, text: "Tk 1,250" }, { x: 130, y: 20, text: "Shop" }], 10, 32);
    expect(lines).toEqual([`Total${" ".repeat(19)}Tk 1,250`, `${" ".repeat(13)}Shop`]);
  });
  it("never runs over the paper or glues words together", () => {
    expect(wordsToLines([{ x: 300, y: 0, text: "123456" }], 10, 32)[0]).toHaveLength(32);
    expect(wordsToLines([{ x: 0, y: 0, text: "abc" }, { x: 20, y: 0, text: "def" }], 10, 32)).toEqual(["abc def"]);
  });
  it("turns what the printer lacks into what it has", () => expect([plainWord("৳1,250"), plainWord("a·b"), plainWord("2×"), plainWord("ধন্যবাদ"), plainWord("৳১২৫")]).toEqual(["Tk 1,250", "a-b", "2x", null, "Tk 125"]));
  it("leaves Bangla out, with the stroke before it, and keeps the rest in place", () => {
    expect(withoutBangla("Invoice / চালান BR1")).toBe(`Invoice${" ".repeat(9)}BR1`);
    expect(withoutBangla("ধন্যবাদ, আবার আসবেন").trim()).toBe("");
  });
});

it("light logos are dithered, the letters around them untouched", () => {
  const grey = new Uint8ClampedArray(32 * 8).fill(200);
  ditherPart(grey, 32, 8, { x: 8, y: 0, w: 16, h: 8 });
  const part = [...grey].filter((_, i) => i % 32 >= 8 && i % 32 < 24);
  expect(new Set(part)).toEqual(new Set([0, 255]));
  expect(part.filter(v => v === 0).length / part.length).toBeCloseTo(0.22, 1);
  expect(grey[0]).toBe(200);
});

describe("camera", () => {
  const draw = (modules: ArrayLike<unknown>, px = 3) => {
    const w = (modules.length + 30) * px, h = 80, grey = new Uint8ClampedArray(w * h).fill(240);
    for (let y = 10; y < 70; y++) for (let i = 0; i < modules.length; i++) if (modules[i]) grey.fill(20, y * w + (i + 15) * px, y * w + (i + 16) * px);
    return [grey, w, h] as const;
  };
  it("our own reader reads both kinds of shop barcodes, and says nothing about an empty picture", async () => {
    const read = await greyReader();
    expect(read(...draw(ean13Modules("8901234567890")!))).toBe("8901234567890");
    expect(read(...draw(code128Modules("SKU-1042")!))).toBe("SKU-1042");
    expect(read(new Uint8ClampedArray(300 * 80).fill(240), 300, 80)).toBeNull();
  });
  it("counts a code once while it stays in view", () => {
    const o = new Once(1000);
    expect([o.fresh("a", 0), o.fresh("a", 400), o.fresh("a", 1300), o.fresh("b", 1350), o.fresh("a", 1400), o.fresh("a", 3000)]).toEqual([true, false, false, true, true, true]);
  });
});
