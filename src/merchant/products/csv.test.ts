import { describe, expect, it } from "vitest";
import { detectSeparator, parseCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quoted fields with commas, quotes and newlines", () => {
    expect(parseCsv('name,price\n"Bulb, 12W",120\n"Say ""hi""",5\n"two\nlines",1\n')).toEqual([
      ["name", "price"], ["Bulb, 12W", "120"], ['Say "hi"', "5"], ["two\nlines", "1"],
    ]);
  });
  it("handles BOM, CRLF and blank lines", () => {
    expect(parseCsv("﻿a,b\r\n\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("detects semicolons and tabs", () => {
    expect(detectSeparator("a;b;c\n1;2;3")).toBe(";");
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});
