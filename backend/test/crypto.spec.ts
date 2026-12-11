import { describe, expect, it } from "vitest";
import { hashSecret, verifySecret } from "../src/common/crypto/passwords.js";
import { SecretBox } from "../src/common/crypto/secretbox.js";
import { base32Encode, hotp, totpAt, verifyTotp } from "../src/common/crypto/totp.js";

describe("passwords (argon2id)", () => {
  it("verifies the right password and refuses a wrong one", async () => {
    const h = await hashSecret("correct horse battery");
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifySecret("correct horse battery", h)).toBe(true);
    expect(await verifySecret("correct horse batterY", h)).toBe(false);
    expect(await verifySecret("anything", "garbage")).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashSecret("same")).not.toBe(await hashSecret("same"));
  });
});

describe("TOTP (RFC 4226 / 6238 test vectors)", () => {
  const key = Buffer.from("12345678901234567890");

  it("matches the RFC 4226 HOTP values", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expect(expected.map((_, i) => hotp(key, i))).toEqual(expected);
  });

  it("matches the RFC 6238 SHA-1 values (last 6 digits)", () => {
    const secret = base32Encode(key);
    expect(totpAt(secret, 59_000)).toBe("287082");
    expect(totpAt(secret, 1_111_111_109_000)).toBe("081804");
    expect(totpAt(secret, 1_234_567_890_000)).toBe("005924");
    expect(totpAt(secret, 2_000_000_000_000)).toBe("279037");
  });

  it("accepts one step of clock drift and refuses a reused code", () => {
    const secret = base32Encode(key);
    const now = 1_234_567_890_000;
    const step = verifyTotp(secret, totpAt(secret, now - 30_000), now);
    expect(step).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 90_000), now)).toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now), now, Math.floor(now / 30_000))).toBeNull();
  });
});

describe("SecretBox (AES-256-GCM)", () => {
  it("round-trips and detects tampering", () => {
    const box = new SecretBox(Buffer.alloc(32, 1).toString("base64"));
    const sealed = box.seal("JBSWY3DPEHPK3PXP");
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(box.open(sealed)).toBe("JBSWY3DPEHPK3PXP");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => box.open(parts.join("."))).toThrow();
  });
});
