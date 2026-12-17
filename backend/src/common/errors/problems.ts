import { createHash } from "node:crypto";

/**
 * What went wrong on this server, for Super Admin → Settings → Problems. Any code may call noteProblem(): it only
 * remembers, so it can't fail or slow anything down. ProblemLog writes what is remembered every few seconds.
 * No personal data: messages are cleaned here, and neither what was sent nor what was answered is kept.
 */
export type ProblemSource = "server" | "job" | "screen";
export type Noted = {
  source: ProblemSource;
  /** where: "POST /t/:slug/sales", "billing.run", "/:shop/admin/pos" */
  place: string;
  err: unknown;
  tenantId?: string | null;
  requestId?: string | null;
};
export type Problem = { fingerprint: string; source: ProblemSource; place: string; message: string; stack: string; times: number; firstAt: Date; lastAt: Date; tenantId: string | null; requestId: string | null };

/** Different problems held at once. A storm of them must not fill the memory while the database is away. */
const MAX_HELD = 200;
const held = new Map<string, Problem>();

/** Takes out what could be about a person or be a secret: emails, numbers, quoted and compared values, long keys. */
export function clean(text: string): string {
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[address]")
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi, "[email]")
    .replace(/=\((?:[^()]|\([^()]*\))*\)/g, "=([value])")
    .replace(/"(?:[^"\\\n]|\\.){1,400}"/g, (m) => (/^"[a-z_.]{1,60}"$/.test(m) ? m : '"[value]"'))
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]")
    .replace(/\b(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{24,}\b/g, "[key]")
    .replace(/\+?[0-9\u09E6-\u09EF][0-9\u09E6-\u09EF\s-]{4,}[0-9\u09E6-\u09EF]/g, "[number]");
}

/** Prisma puts the call with its values first and the reason on the last line. */
const reasonOf = (err: Error): string => {
  const lines = err.message.split("\n").map((l) => l.trim()).filter(Boolean);
  return (err.message.includes("invocation") ? lines[lines.length - 1] : lines[0]) ?? "";
};
/** Only the places in the code: a stack begins with the message, which may hold values. */
const frames = (stack: string | undefined): string[] =>
  (stack ?? "").split("\n").map((l) => l.trim()).filter((l) => /^at |^[^\s]*@.*:\d+:\d+$/.test(l)).slice(0, 12)
    .map((l) => l.replace(/(?:file|https?):\/\/(?:[^/\s)]*)\//g, "/").replace(`${process.cwd()}/`, "").replace(/\?[^:\s)]*/g, "").slice(0, 300));

export function noteProblem(n: Noted): void {
  try {
    const err = n.err instanceof Error ? n.err : new Error(typeof n.err === "string" ? n.err : "Unknown error");
    const code = (err as { code?: unknown }).code;
    const name = `${err.name}${typeof code === "string" && /^[A-Za-z0-9_]{2,40}$/.test(code) ? ` ${code}` : ""}`;
    const message = `${name}: ${clean(reasonOf(err)) || "no message"}`.slice(0, 500);
    const at = frames(err.stack), own = at.find((l) => !l.includes("node_modules") && !l.includes("node:")) ?? "";
    const fingerprint = createHash("sha256").update([n.source, n.place, message, own].join("\n")).digest("hex").slice(0, 40);
    add({ fingerprint, source: n.source, place: n.place.slice(0, 200), message, stack: at.join("\n"), times: 1, firstAt: new Date(), lastAt: new Date(), tenantId: n.tenantId ?? null, requestId: n.requestId ?? null });
  } catch {
    // remembering a problem must never make one
  }
}

function add(p: Problem): void {
  const h = held.get(p.fingerprint);
  if (h) held.set(p.fingerprint, { ...h, times: h.times + p.times, firstAt: p.firstAt < h.firstAt ? p.firstAt : h.firstAt, lastAt: p.lastAt > h.lastAt ? p.lastAt : h.lastAt, tenantId: p.tenantId ?? h.tenantId, requestId: p.requestId ?? h.requestId });
  else if (held.size < MAX_HELD) held.set(p.fingerprint, p);
}

/** Everything held, which is then forgotten here. */
export function takeProblems(): Problem[] {
  const all = [...held.values()];
  held.clear();
  return all;
}
/** The database didn't take them: keep them for the next round. */
export const putBack = (list: Problem[]): void => list.forEach(add);
