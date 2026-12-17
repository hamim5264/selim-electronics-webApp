import { describe, expect, it } from "vitest";
import { deviceOf } from "./installApp";
import { isNewer } from "./offlineApp";

describe("which steps to show", () => {
  it("tells a phone, a tablet and a computer apart", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe("iphone");
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("iphone"); // an iPad says it is a Mac
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe("computer");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 15; SM-A165F)", 5)).toBe("android");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10)).toBe("computer");
  });
});

describe("a newer version", () => {
  it("is one whose files no longer have the ones on screen", () => {
    expect(isNewer(["assets/index-a1.js"], ["assets/index-a1.js", "assets/pos-b2.js"])).toBe(false);
    expect(isNewer(["assets/index-a1.js"], ["assets/index-c3.js", "assets/pos-b2.js"])).toBe(true);
    expect(isNewer([], ["assets/index-c3.js"])).toBe(false);
  });
});
