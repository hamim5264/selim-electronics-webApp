import { describe, expect, it } from "vitest";
import { DEFAULT_PLATFORM_NAME, brandText, shortName } from "./brand";

describe("the platform's own name in every text", () => {
  it("leaves the texts alone until it is changed", () => expect(brandText("Welcome to DevEngine POS", DEFAULT_PLATFORM_NAME)).toBe("Welcome to DevEngine POS"));
  it("swaps both forms, and the Bangla one", () => {
    expect(brandText("DevEngine POS by DevEngine", "Dokan POS")).toBe("Dokan POS by Dokan");
    expect(brandText("ডেভইঞ্জিন সাপোর্ট", "Dokan POS")).not.toContain("ডেভইঞ্জিন");
  });
  it("shortName", () => expect([shortName("Dokan POS"), shortName("Dokan")]).toEqual(["Dokan", "Dokan"]));
});
