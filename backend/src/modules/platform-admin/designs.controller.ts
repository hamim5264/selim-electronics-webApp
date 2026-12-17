import { Body, Controller, HttpCode, Inject, Injectable, Put } from "@nestjs/common";
import { DesignSaveInput } from "@devengine/contracts/online-store";
import type { PlatformState } from "@devengine/contracts/platform";
import { designItems, type DesignRules } from "@devengine/core/designs";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";

/** The saved rules, and what each shop's website uses (its live design, or its draft before it goes live). */
export async function readDesigns(tx: Tx): Promise<PlatformState["designs"]> {
  const rules: DesignRules = {};
  for (const r of await tx.designItem.findMany()) (rules[r.kind as "theme"] ??= {})[r.key] = r.rule as NonNullable<DesignRules["theme"]>[string];
  const use = await tx.storeStatus.findMany();
  return { rules, use: use.map((u) => ({ tenantId: u.tenantId, live: u.live, theme: u.theme, template: u.template, palette: u.palette })) };
}

/** Super Admin: which plans and shops may use a theme, template or palette. Checked again each time a shop publishes. */
@Injectable()
export class DesignsService {
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(ClsService) private readonly cls: ClsService<RequestContext>) {}

  save(i: DesignSaveInput): Promise<void> {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", "catalogue.edit")) throw new AppError("forbidden", "Your role can't do this.");
    const named = i.items.map((x) => {
      const item = designItems(x.kind).find((d) => d.key === x.key);
      if (!item) throw new AppError("not_found", `There is no ${x.kind} "${x.key}".`);
      return { ...x, name: item.name };
    });
    return this.db.run("designs.save", async (tx) => {
      const plans = new Set((await tx.plan.findMany({ select: { id: true } })).map((p) => p.id));
      if (named.some((x) => x.rule.planIds.some((p) => !plans.has(p)))) throw new AppError("validation_failed", "One of these plans doesn't exist any more. Reload the page.");
      for (const { kind, key, rule } of named) {
        const data = { rule: rule as unknown as JsonInput, updatedBy: this.cls.get("userId") ?? null };
        await tx.designItem.upsert({ where: { kind_key: { kind, key } }, create: { kind, key, ...data }, update: data });
      }
      await audit(tx, {
        tenantId: null, actorKind: "platform", actorId: this.cls.get("userId"), action: "design.save", target: named.length === 1 ? `design:${named[0].kind}:${named[0].key}` : "design:matrix",
        details: { summary: `Store designs: changed who can use ${named.map((x) => `${x.name} (${x.kind})`).slice(0, 12).join(", ")}${named.length > 12 ? " and more" : ""}` }, requestId: this.cls.getId(),
      });
    });
  }
}

@PlatformOnly()
@Controller("platform/designs")
export class DesignsController {
  constructor(@Inject(DesignsService) private readonly svc: DesignsService) {}

  @Put()
  @HttpCode(204)
  save(@Body(new ZodPipe(DesignSaveInput)) body: DesignSaveInput): Promise<void> {
    return this.svc.save(body);
  }
}
