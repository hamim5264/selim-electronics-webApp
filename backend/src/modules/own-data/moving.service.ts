import { Inject, Injectable } from "@nestjs/common";
import type { MovingCheck, MovingInput, MovingView } from "@devengine/contracts/open-data";
import type { MovingKind, MovingRow, Problem } from "@devengine/core/moving";
import { AppError } from "../../common/errors/app-error.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { assertBranches, auditAs, jobWho, type Who } from "../tenancy/who.js";
import { factsFor, planRow, type Options } from "./moving-plan.js";
import { Kept, MovingRows, touched, type Undo } from "./moving-rows.js";

type Job = NonNullable<Awaited<ReturnType<Tx["dataImport"]["findFirst"]>>>;
const BUSY = ["queued", "running", "undoing"], CHANGED = ["created", "updated"], PROBLEMS = 500, PAGE = 200;
/** An import nobody has touched for this long has no worker any more. */
const STUCK_MS = 30 * 60_000;
const RIGHTS: Record<MovingKind, string[]> = { customers: ["customers.create"], suppliers: ["suppliers.create"], products: ["products.create"], stock: ["stock.adjust"] };

/**
 * Bring your old data: customers and suppliers with what is still open, products, and what is on the shelf. The browser
 * reads the file and sends rows; here they are compared with the shop (check) and then written one by one by the
 * worker, each with its result in the same transaction. So a job that stops goes on at the next row, the same import
 * sent twice is one import, and a whole import can be taken back as long as nothing was done with it.
 */
@Injectable()
export class MovingService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
    @Inject(MovingRows) private readonly rows: MovingRows,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
  ) {}

  private mayDo(who: Who, kind: MovingKind, i?: MovingInput): void {
    const needs = [...RIGHTS[kind]];
    if (i?.kind === "products" && i.onExisting === "update") needs.push("products.edit", ...(i.rows.some((r) => r.qty !== undefined) ? ["stock.adjust"] : []));
    if (i?.kind === "customers" && i.rows.some((r) => r.due)) {
      needs.push("khata.write");
      if (!who.has("khata.core")) throw new AppError("feature_locked", "Your plan doesn't include the khata.", { feature: "khata.core" });
    }
    if (i?.kind === "suppliers" && i.rows.some((r) => r.payable)) needs.push("suppliers.edit");
    const missing = needs.find((p) => !who.can(p));
    if (missing) throw new AppError("forbidden", "Your role doesn't allow this.", { permission: missing });
  }

  /** Nothing is written: what would happen with every row. */
  async check(who: Who, i: MovingInput): Promise<MovingCheck> {
    this.mayDo(who, i.kind, i);
    return this.db.run(async (tx) => {
      if (i.branchId) await assertBranches(tx, who, [i.branchId]);
      const f = await factsFor(tx, i.kind, i.rows, i), counts: MovingCheck["counts"] = { create: 0, update: 0, skip: 0, fail: 0 };
      const max = who.max("limit.products"), used = max === undefined || i.kind !== "products" ? 0 : Number((await tx.tenantUsage.findFirst({ where: { key: "limit.products" } }))?.used ?? 0);
      const rows = i.rows.map((r) => {
        let { will, problem } = planRow(i.kind, r, f, i);
        if (will === "create" && i.kind === "products" && max !== undefined && used + counts.create >= max) { will = "fail"; problem = { code: "plan_limit" }; }
        counts[will]++;
        return { line: r.line, will, problem };
      });
      return { rows, counts };
    }, { timeout: 30_000 });
  }

  async start(who: Who, i: MovingInput): Promise<MovingView> {
    this.mayDo(who, i.kind, i);
    let again = false;
    try {
      await this.db.run(async (tx) => {
        const old = await tx.dataImport.findFirst({ where: { id: i.id } });
        if (old) { again = true; return; }
        if (i.branchId) await assertBranches(tx, who, [i.branchId]);
        await tx.dataImport.updateMany({ where: { status: { in: BUSY }, updatedAt: { lt: new Date(Date.now() - STUCK_MS) } }, data: { status: "failed", finishedAt: new Date() } });
        await tx.dataImport.create({ data: { id: i.id, tenantId: who.tenantId, kind: i.kind, fileName: i.fileName, branchId: i.branchId, onExisting: i.onExisting, stockMode: i.stockMode, total: i.rows.length, createdBy: who.userId, createdByName: who.name, createdAt: new Date() } });
        await tx.dataImportRow.createMany({ data: i.rows.map((r) => ({ tenantId: who.tenantId, importId: i.id, line: r.line, data: (i.kind === "products" ? { ...r, vatIn: i.priceIncludesVat } : r) as JsonInput })) });
        await auditAs(tx, who, "import.start", `import:${i.id}`, { kind: i.kind, rows: i.rows.length });
      }, { timeout: 60_000 });
    } catch (e) {
      if (!isUniqueClash(e)) throw e;
      // The same press twice, or another import of the shop that is still running.
      const mine = await this.db.runPlain((tx) => tx.dataImport.count({ where: { id: i.id } }));
      if (!mine) throw new AppError("version_conflict", "Another import is still running. Wait until it's finished.", { reason: "import_running" });
      again = true;
    }
    if (!again) await this.enqueue("data.import", who.tenantId, i.id, "failed");
    return this.get(i.id);
  }

  private async enqueue(name: "data.import" | "data.undo", tenantId: string, id: string, back: string): Promise<void> {
    try {
      await this.queue.add(name, { tenantId, id });
    } catch (e) {
      await this.db.run((tx) => tx.dataImport.updateMany({ where: { id, status: { in: BUSY } }, data: { status: back, finishedAt: new Date() } }));
      throw e;
    }
  }

  list(): Promise<{ items: MovingView[] }> {
    return this.db.run(async (tx) => {
      const all = await tx.dataImport.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20 });
      const counts = await tx.dataImportRow.groupBy({ by: ["importId", "state"], where: { importId: { in: all.map((j) => j.id) } }, _count: true });
      return { items: all.map((j) => view(j, Object.fromEntries(counts.filter((c) => c.importId === j.id).map((c) => [c.state, c._count])), [])) };
    });
  }
  get(id: string): Promise<MovingView> {
    return this.db.runPlain(async (tx) => {
      const j = await tx.dataImport.findFirst({ where: { id } });
      if (!j) throw new AppError("not_found", "Import not found.");
      const counts = await tx.dataImportRow.groupBy({ by: ["state"], where: { importId: id }, _count: true });
      const said = await tx.$queryRaw<{ line: number; state: string; problem: Problem }[]>`select line, state, problem from data_import_rows where import_id = ${id}::uuid and problem is not null order by line limit ${PROBLEMS}`;
      return view(j, Object.fromEntries(counts.map((c) => [c.state, c._count])), said);
    });
  }

  /** The whole import, or nothing: refused as soon as one of its rows was used or changed. */
  async undo(who: Who, id: string): Promise<MovingView> {
    await this.db.run(async (tx) => {
      const j = await tx.dataImport.findFirst({ where: { id } });
      if (!j) throw new AppError("not_found", "Import not found.");
      this.mayDo(who, j.kind as MovingKind);
      if (who.branchIds && j.branchId) await assertBranches(tx, who, [j.branchId]);
      if (j.status === "undoing" || j.status === "undone") return;
      if (j.status !== "done" && j.status !== "failed") throw new AppError("version_conflict", "This import is still running.");
      const rows = await tx.dataImportRow.findMany({ where: { importId: id, state: { in: CHANGED } }, orderBy: { line: "asc" } });
      if (!rows.length) throw new AppError("version_conflict", "This import changed nothing.");
      const hits = await touched(tx, j.kind as MovingKind, id, j.createdAt, rows.map((r) => ({ id: r.entityId!, undo: r.undo as Undo })));
      if (hits.size) {
        const lines = rows.filter((r) => hits.has(r.entityId!)).slice(0, 20).map((r) => ({ line: r.line, problem: { code: hits.get(r.entityId!)! } }));
        throw new AppError("version_conflict", "Some of it was used or changed after the import, so it can't be taken back.", { reason: "touched", count: hits.size, lines });
      }
      // The index lets one import or undo run at a time.
      const { count } = await tx.dataImport.updateMany({ where: { id, status: j.status }, data: { status: "undoing", undoneBy: who.userId, undoneByName: who.name } });
      if (count) await auditAs(tx, who, "import.undo", `import:${id}`, { kind: j.kind, rows: rows.length });
    }, { timeout: 60_000 }).catch((e: unknown) => { throw isUniqueClash(e) ? new AppError("version_conflict", "Another import is still running. Wait until it's finished.", { reason: "import_running" }) : e; });
    const now = await this.get(id);
    if (now.status === "undoing") await this.enqueue("data.undo", who.tenantId, id, "done");
    return now;
  }

  // ── in the worker ─────────────────────────────────────────────────────────────────────
  async run(tenantId: string, id: string): Promise<void> {
    const job = await this.take(tenantId, id, ["queued", "running"], "running");
    if (!job) return;
    const who = jobWho(await this.entitlements.load(tenantId), { userId: job.createdBy, name: job.createdByName }), kind = job.kind as MovingKind, o: Options = job;
    await this.each(tenantId, id, ["waiting"], async (line) => {
      try {
        await this.db.runAs(tenantId, async (tx) => {
          const row = await this.claim(tx, id, line, ["waiting"]);
          if (!row) return;
          const data = row.data as unknown as MovingRow[MovingKind], plan = planRow(kind, data, await factsFor(tx, kind, [data], o), o);
          const done = plan.will === "create" || plan.will === "update" ? await this.rows.apply(tx, who, kind, id, o, data, plan) : null;
          await tx.dataImportRow.updateMany({ where: { importId: id, line }, data: { data: {}, state: done?.state ?? (plan.will === "skip" ? "skipped" : "failed"), entityId: done?.entityId ?? plan.id ?? null, undo: done && done.state !== "skipped" ? (done.undo as JsonInput) : undefined, problem: ((done ? done.problem : plan.problem) ?? undefined) as JsonInput | undefined } });
        }, { timeout: 30_000 });
      } catch (e) {
        const problem = problemOf(e);
        if (!problem) throw e; // the database or the server failed, not the row: the job is tried again from here
        await this.db.runAs(tenantId, (tx) => tx.dataImportRow.updateMany({ where: { importId: id, line, state: "waiting" }, data: { data: {}, state: "failed", problem: problem as JsonInput } }));
      }
    });
    await this.db.runAs(tenantId, (tx) => tx.dataImport.updateMany({ where: { id, status: "running" }, data: { status: "done", finishedAt: new Date() } }));
  }

  async runUndo(tenantId: string, id: string): Promise<void> {
    const job = await this.take(tenantId, id, ["undoing"], "undoing");
    if (!job) return;
    const who = jobWho(await this.entitlements.load(tenantId), { userId: job.undoneBy!, name: job.undoneByName! }), kind = job.kind as MovingKind;
    await this.each(tenantId, id, CHANGED, async (line) => {
      try {
        await this.db.runAs(tenantId, async (tx) => {
          const row = await this.claim(tx, id, line, CHANGED);
          if (!row) return;
          await this.rows.undo(tx, who, kind, id, job.createdAt, row.entityId!, row.undo as Undo);
          await tx.dataImportRow.updateMany({ where: { importId: id, line }, data: { state: "undone" } });
        }, { timeout: 30_000 });
      } catch (e) {
        // Used in the moments since the check: that line stays as it is.
        const problem: Problem | null = e instanceof Kept ? { code: e.code } : problemOf(e);
        if (!problem) throw e;
        await this.db.runAs(tenantId, (tx) => tx.dataImportRow.updateMany({ where: { importId: id, line, state: { in: CHANGED } }, data: { state: "kept", problem: problem as JsonInput } }));
      }
    });
    await this.db.runAs(tenantId, (tx) => tx.dataImport.updateMany({ where: { id, status: "undoing" }, data: { status: "undone", undoneAt: new Date() } }));
  }

  /** After the last try: the person sees that it stopped, and how far it got. */
  async fail(tenantId: string, id: string): Promise<void> {
    await this.db.runAs(tenantId, async (tx) => {
      await tx.dataImport.updateMany({ where: { id, status: { in: ["queued", "running"] } }, data: { status: "failed", finishedAt: new Date() } });
      await tx.dataImport.updateMany({ where: { id, status: "undoing" }, data: { status: "done" } });
      await tx.dataImportRow.updateMany({ where: { importId: id, state: "waiting" }, data: { data: {} } });
    });
  }

  private take(tenantId: string, id: string, from: string[], to: string): Promise<Job | null> {
    return this.db.runAs(tenantId, async (tx) => ((await tx.dataImport.updateMany({ where: { id, status: { in: from } }, data: { status: to } })).count ? tx.dataImport.findFirst({ where: { id } }) : null));
  }
  /** The row, locked: two workers can't both do it. */
  private async claim(tx: Tx, importId: string, line: number, states: string[]) {
    const [hit] = await tx.$queryRaw<{ line: number }[]>`select line from data_import_rows where import_id = ${importId}::uuid and line = ${line} and state = any(${states}::text[]) for update`;
    return hit ? tx.dataImportRow.findFirst({ where: { importId, line } }) : null;
  }
  private async each(tenantId: string, importId: string, states: string[], fn: (line: number) => Promise<void>): Promise<void> {
    for (let after = -1; ; ) {
      const page = await this.db.runAs(tenantId, async (tx) => {
        await tx.dataImport.updateMany({ where: { id: importId }, data: { updatedAt: new Date() } });
        return tx.dataImportRow.findMany({ where: { importId, state: { in: states }, line: { gt: after } }, orderBy: { line: "asc" }, take: PAGE, select: { line: true } });
      });
      for (const r of page) await fn(r.line);
      if (page.length < PAGE) return;
      after = page.at(-1)!.line;
    }
  }
}

function view(j: Job, n: Record<string, number>, problems: MovingView["problems"]): MovingView {
  const c = (k: string) => n[k] ?? 0, undone = c("undone"), changed = c("created") + c("updated");
  return {
    id: j.id, kind: j.kind as MovingKind, fileName: j.fileName, status: j.status as MovingView["status"], total: j.total, processed: j.status === "undoing" || j.status === "undone" ? undone + c("kept") : j.total - c("waiting"),
    created: c("created"), updated: c("updated"), skipped: c("skipped"), failed: c("failed"), kept: c("kept"), by: j.createdByName, createdAt: j.createdAt.toISOString(), finishedAt: j.finishedAt?.toISOString() ?? null, undoneAt: j.undoneAt?.toISOString() ?? null,
    canUndo: (j.status === "done" || j.status === "failed") && changed > 0, problems,
  };
}

/** What to tell about a row that is wrong, or null when it isn't the row's fault. */
function problemOf(e: unknown): Problem | null {
  if (e instanceof AppError) return e.code === "limit_reached" ? { code: "plan_limit" } : e.code === "internal" || e.code === "unavailable" ? null : { code: "other", v: e.message.slice(0, 200) };
  if (isUniqueClash(e)) return { code: "other", v: "This phone, SKU or barcode is already used." };
  const issues = (e as { issues?: { path: PropertyKey[]; message: string }[] }).issues;
  return Array.isArray(issues) ? { code: "other", v: issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 200) } : null;
}
