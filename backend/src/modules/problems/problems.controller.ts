import { Body, Controller, Get, HttpCode, Inject, Ip, Module, Post } from "@nestjs/common";
import { FixedInput, ScreenProblemInput, type ProblemList } from "@devengine/contracts/problems";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import { PlatformOnly, Public } from "../../common/auth/public.decorator.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { noteProblem } from "../../common/errors/problems.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import { ProblemLog } from "./problem-log.js";

const SHOWN = 200;

/** Super Admin → Settings → Problems. */
@PlatformOnly()
@Controller("platform/problems")
export class ProblemsController {
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(ProblemLog) private readonly log: ProblemLog, @Inject(ClsService) private readonly cls: ClsService<RequestContext>) {}

  @Get()
  async list(): Promise<ProblemList> {
    await this.log.flush();
    return this.db.run("problems.list", async (tx) => {
      const newest = { orderBy: { lastAt: "desc" }, take: SHOWN } as const;
      const open = await tx.platformProblem.findMany({ where: { fixedAt: null }, ...newest }), fixed = await tx.platformProblem.findMany({ where: { fixedAt: { not: null } }, ...newest });
      const all = [...open, ...fixed];
      const shops = new Map((await tx.tenant.findMany({ where: { id: { in: all.flatMap((p) => (p.shopId ? [p.shopId] : [])) } }, select: { id: true, nameEn: true } })).map((t) => [t.id, t.nameEn]));
      return {
        open: await tx.platformProblem.count({ where: { fixedAt: null } }),
        items: all.map((p) => ({
          id: p.id, source: p.source as ProblemList["items"][number]["source"], place: p.place, message: p.message, stack: p.stack, times: p.times, firstAt: p.firstAt.toISOString(), lastAt: p.lastAt.toISOString(),
          shop: p.shopId ? { id: p.shopId, name: shops.get(p.shopId) ?? "A shop" } : null, requestId: p.requestId, version: p.version, cameBack: p.cameBack, fixedAt: p.fixedAt?.toISOString() ?? null, fixedBy: p.fixedBy,
        })),
      };
    });
  }

  /** Marks problems as fixed (or not after all). Seen again, they open by themselves. */
  @Post("fixed")
  @HttpCode(204)
  async fixed(@Body(new ZodPipe(FixedInput)) body: FixedInput): Promise<void> {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", "settings.edit")) throw new AppError("forbidden", "Your role can't do this.");
    const me = this.cls.get("userId") ?? "";
    await this.db.run("problems.fixed", async (tx) => {
      const by = await tx.platformUser.findUnique({ where: { id: me }, select: { name: true } });
      const { count } = await tx.platformProblem.updateMany({ where: { id: { in: body.ids }, fixedAt: body.fixed ? null : { not: null } }, data: body.fixed ? { fixedAt: new Date(), fixedBy: by?.name ?? "", cameBack: false } : { fixedAt: null, fixedBy: null } });
      if (!count) return;
      const one = body.ids.length === 1 ? await tx.platformProblem.findUnique({ where: { id: body.ids[0] }, select: { place: true } }) : null;
      await audit(tx, { actorKind: "platform", actorId: me, action: "settings.problem_fixed", target: "settings:problems", details: { summary: `${body.fixed ? "Marked as fixed" : "Opened again"}: ${one ? one.place : `${count} problems`}` }, requestId: this.cls.getId() });
    });
  }
}

/** A screen of the web app that crashed says so here. Open to everybody, because the sign-in page can crash too; so it is limited, and only cleaned text is kept. */
@Controller("problems")
export class ScreenProblemsController {
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(RateLimiter) private readonly limiter: RateLimiter) {}

  @Public()
  @Post("screen")
  @HttpCode(204)
  async screen(@Body(new ZodPipe(ScreenProblemInput)) body: ScreenProblemInput, @Ip() ip: string): Promise<void> {
    await this.limiter.hit(`screen-problem:${ip}`, 30, 3600);
    await this.limiter.hit("screen-problem:all", 500, 3600);
    const shop = body.shop ? await this.db.run("problems.shop", (tx) => tx.tenant.findUnique({ where: { slug: body.shop }, select: { id: true } })) : null;
    const err = new Error(body.message);
    err.name = body.name;
    err.stack = body.stack;
    noteProblem({ source: "screen", place: body.page, err, tenantId: shop?.id });
  }
}

@Module({ controllers: [ProblemsController, ScreenProblemsController] })
export class ProblemsModule {}
