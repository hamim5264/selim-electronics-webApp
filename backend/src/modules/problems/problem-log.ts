import { Global, Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { putBack, takeProblems } from "../../common/errors/problems.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { PlatformDb } from "../../db/platform-db.js";

const EVERY_MS = 5_000;
/** A problem nobody saw again for this long is forgotten. */
export const KEEP_DAYS = 90;

/** Writes what noteProblem() remembered. The same problem stays one row with a count; a fixed one that returns opens again. */
@Injectable()
export class ProblemLog implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("ProblemLog");
  private timer?: NodeJS.Timeout;
  private busy: Promise<void> | null = null;
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(ENV) private readonly env: Env) {}

  onModuleInit(): void {
    if (this.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.flush(), EVERY_MS);
    this.timer.unref();
  }
  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    if (this.env.NODE_ENV !== "test") await this.flush(); // test files share a database
  }

  flush(): Promise<void> {
    return (this.busy ??= this.write().finally(() => (this.busy = null)));
  }

  private async write(): Promise<void> {
    const list = takeProblems();
    if (!list.length) return;
    try {
      await this.db.run("problems.write", async (tx) => {
        // one order for everybody: the API and the worker may write the same ones at the same time
        for (const p of list.sort((a, b) => (a.fingerprint < b.fingerprint ? -1 : 1))) {
          await tx.$executeRaw`
            insert into platform_problems (id, fingerprint, source, place, message, stack, times, first_at, last_at, shop_id, request_id, version)
            values (${newId()}::uuid, ${p.fingerprint}, ${p.source}, ${p.place}, ${p.message}, ${p.stack}, ${p.times}, ${p.firstAt}, ${p.lastAt}, ${p.tenantId}::uuid, ${p.requestId}, ${this.env.APP_VERSION})
            on conflict (fingerprint) do update set times = platform_problems.times + excluded.times, last_at = greatest(platform_problems.last_at, excluded.last_at), stack = excluded.stack,
              shop_id = coalesce(excluded.shop_id, platform_problems.shop_id), request_id = coalesce(excluded.request_id, platform_problems.request_id), version = excluded.version,
              came_back = platform_problems.came_back or platform_problems.fixed_at is not null, fixed_at = null, fixed_by = null`;
        }
      });
    } catch (err) {
      putBack(list);
      this.log.warn({ err: (err as Error).name, held: list.length }, "problems could not be written yet");
    }
  }

  async sweep(now = new Date()): Promise<number> {
    return this.db.run("problems.sweep", async (tx) => (await tx.platformProblem.deleteMany({ where: { lastAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } })).count);
  }
}

@Global()
@Module({ providers: [ProblemLog], exports: [ProblemLog] })
export class ProblemLogModule {}
