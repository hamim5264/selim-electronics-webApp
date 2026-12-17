// Code rules that a type checker can't see (backend/AGENTS.md §3.2 and §3.4).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("../src", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "generated" ? [] : files(p);
    return p.endsWith(".ts") ? [p] : [];
  });
}

const all = files(src).map((p) => ({ path: relative(src, p), text: readFileSync(p, "utf8") }));

describe("architecture rules", () => {
  it("only src/db/ imports the Prisma client", () => {
    const offenders = all
      .filter((f) => !f.path.startsWith("db/"))
      .filter((f) => /from ["'](@prisma\/client|[./]*\/?generated\/prisma[^"']*)["']/.test(f.text))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("only src/db/ uses PrismaService", () => {
    const offenders = all.filter((f) => !f.path.startsWith("db/") && /\bPrismaService\b/.test(f.text)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("only sign-in, applications, tenancy and till code use AuthDb (the auth scope)", () => {
    // access/: a registered till signs staff in by PIN before any member is known.
    const allowed = ["db/", "modules/auth/", "modules/platform-auth/", "modules/applications/", "modules/tenancy/", "modules/access/"];
    const offenders = all.filter((f) => !allowed.some((a) => f.path.startsWith(a)) && /\bAuthDb\b/.test(f.text)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("only billing works in a shop and in platform mode at once (ADR-009)", () => {
    const offenders = all.filter((f) => !f.path.startsWith("modules/billing/") && f.path !== "db/tenant-db.ts" && /\brunBilling\b/.test(f.text)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("only the database manager opens the database like that (ADR-012)", () => {
    const offenders = all.filter((f) => !f.path.startsWith("modules/database/") && !f.path.startsWith("db/") && /\bDataDb\b/.test(f.text)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("never uses the unsafe raw-SQL methods", () => {
    const offenders = all.filter((f) => /\$(queryRawUnsafe|executeRawUnsafe)\b/.test(f.text)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("keeps every source file under 800 lines", () => {
    const long = all.filter((f) => f.text.split("\n").length > 800).map((f) => f.path);
    expect(long).toEqual([]);
  });
});
