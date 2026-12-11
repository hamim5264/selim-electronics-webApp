import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

// argon2id with OWASP's recommended minimum (19 MiB, 2 passes, 1 lane). Stored as a PHC
// string so the parameters can be raised later without breaking existing hashes.
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };

const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

export async function hashSecret(plain: string): Promise<string> {
  const nonce = randomBytes(16);
  const hash = await argon2Async("argon2id", { message: plain, nonce, ...PARAMS });
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(nonce)}$${b64(hash)}`;
}

export async function verifySecret(plain: string, stored: string): Promise<boolean> {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(stored);
  if (!m) return false;
  const expected = Buffer.from(m[5], "base64");
  const actual = await argon2Async("argon2id", {
    message: plain,
    nonce: Buffer.from(m[4], "base64"),
    memory: Number(m[1]),
    passes: Number(m[2]),
    parallelism: Number(m[3]),
    tagLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
}

/** A hash to compare against when the account doesn't exist, so timing doesn't reveal it. */
let dummy: Promise<string> | undefined;
export const dummyHash = () => (dummy ??= hashSecret("not-a-real-password"));
