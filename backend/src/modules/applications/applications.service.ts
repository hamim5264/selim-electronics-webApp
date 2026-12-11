import { Inject, Injectable } from "@nestjs/common";
import type { ApplicationInput, ApplicationStatus, ApplicationView, ApproveInput } from "@devengine/contracts/applications";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings } from "../../db/settings.js";
import { setUsage } from "../../db/usage.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { applicationView } from "./application-view.js";

/** Addresses that would collide with app routes or look official. */
/** Always reserved (routes of the app itself); Super Admin adds more in Settings → Reserved slugs. */
const RESERVED = new Set(["admin", "api", "app", "auth", "workspace", "platform", "pricing", "login", "signin", "signup", "register", "help", "support", "devengine", "www", "static", "assets"]);

const OPEN: ApplicationStatus[] = ["pending", "docs_requested"];

/** Platform roles allowed to decide applications (design §7.4). */
const DECIDERS = new Set(["owner", "reviewer", "support"]);

@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(AuthDb) private readonly authDb: AuthDb,
    @Inject(PlatformDb) private readonly platformDb: PlatformDb,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  // ── the applicant ───────────────────────────────────────────────────────────────────

  async submit(input: ApplicationInput): Promise<ApplicationView> {
    const userId = this.cls.get("userId");
    if (!userId) throw new AppError("unauthenticated", "Please sign in.");
    return this.authDb.run(async (tx) => {
      await this.assertNotReserved(tx, input.slug);
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new AppError("unauthenticated", "Please sign in again.");
      const open = await tx.shopApplication.findFirst({ where: { userId, status: { in: OPEN } }, select: { id: true } });
      if (open) throw new AppError("already_exists", "You already have an application under review.");
      await this.assertSlugFree(tx, input.slug);
      if (!(await tx.plan.findUnique({ where: { id: input.requestedPlanId }, select: { id: true } }))) {
        throw new AppError("validation_failed", "Unknown plan.", [{ path: "requestedPlanId", message: "unknown" }]);
      }
      const row = await tx.shopApplication.create({
        data: {
          id: newId(),
          userId,
          businessName: input.businessName,
          slug: input.slug,
          ownerName: input.ownerName,
          phone: user.phone,
          email: input.email?.toLowerCase() ?? user.email,
          vertical: input.vertical,
          district: input.district,
          address: input.address,
          requestedPlanId: input.requestedPlanId,
          details: input.details as JsonInput,
          checklist: { name: false, licence: false, nid: false, address: false },
        },
      });
      await audit(tx, { actorKind: "user", actorId: userId, action: "application.submit", target: `application:${row.id}`, requestId: this.cls.getId() });
      return applicationView(row);
    });
  }

  /** Is a shop address free? (registration wizard, as the owner types) */
  async slugAvailable(slug: string): Promise<boolean> {
    return this.authDb.run(async (tx) => {
      try {
        await this.assertNotReserved(tx, slug);
        await this.assertSlugFree(tx, slug);
        return true;
      } catch {
        return false;
      }
    });
  }

  // ── Super Admin ─────────────────────────────────────────────────────────────────────

  list(status?: ApplicationStatus): Promise<ApplicationView[]> {
    return this.platformDb.run("applications.list", async (tx) =>
      (await tx.shopApplication.findMany({ where: status ? { status } : {}, orderBy: { submittedAt: "desc" }, take: 500 })).map(applicationView),
    );
  }

  get(id: string): Promise<ApplicationView> {
    return this.platformDb.run("applications.get", async (tx) => applicationView(await this.load(tx, id)));
  }

  setChecklist(id: string, checklist: Record<string, unknown>): Promise<ApplicationView> {
    this.assertDecider();
    return this.platformDb.run("applications.checklist", async (tx) => {
      const app = await this.load(tx, id);
      const row = await tx.shopApplication.update({ where: { id: app.id }, data: { checklist: checklist as JsonInput } });
      return applicationView(row);
    });
  }

  requestDocs(id: string, message: string): Promise<ApplicationView> {
    return this.decide(id, "docs_requested", message);
  }

  reject(id: string, message: string): Promise<ApplicationView> {
    return this.decide(id, "rejected", message);
  }

  /**
   * Creates the shop: tenant (trialing on the latest version of the plan), its main branch,
   * the owner's membership, a subscription event and the audit line, in one transaction.
   */
  approve(id: string, input: ApproveInput): Promise<ApplicationView> {
    this.assertDecider();
    const actor = this.cls.get("userId") ?? "";
    return this.platformDb.run("applications.approve", async (tx) => {
      const app = await this.load(tx, id);
      if (!OPEN.includes(app.status as ApplicationStatus)) throw new AppError("version_conflict", "This application was already decided.");
      await this.assertSlugFree(tx, app.slug, app.id);
      const settings = await readSettings(tx);

      const planId = input.planId ?? app.requestedPlanId;
      const version = await tx.planVersion.findFirst({ where: { planId }, orderBy: { version: "desc" } });
      if (!version) throw new AppError("validation_failed", "Unknown plan.", [{ path: "planId", message: "unknown" }]);

      const now = new Date();
      const trialDays = input.trialDays ?? version.trialDays;
      const status = trialDays > 0 ? "trialing" : "active";
      const tenantId = newId();
      await tx.tenant.create({
        data: {
          id: tenantId,
          slug: app.slug,
          nameEn: app.businessName,
          status,
          vertical: app.vertical,
          district: app.district,
          ownerName: app.ownerName,
          ownerPhone: app.phone,
          planVersionId: version.id,
          defaultLang: settings.general.defaultLang,
          trialEndsAt: trialDays > 0 ? new Date(now.getTime() + trialDays * 86_400_000) : null,
        },
      });
      await tx.branch.create({ data: { id: newId(), tenantId, code: "MAIN", nameEn: "Main Store", nameBn: "মূল দোকান" } });
      await tx.tenantMember.create({ data: { id: newId(), tenantId, userId: app.userId, roleId: "role_owner", isOwner: true } });
      await setUsage(tx, tenantId, "limit.staff", 1);
      await setUsage(tx, tenantId, "limit.branches", 1);
      await tx.subscriptionEvent.create({
        data: { id: newId(), tenantId, fromStatus: null, toStatus: status, reason: "Application approved", actor: `platform:${actor}` },
      });
      const row = await tx.shopApplication.update({
        where: { id: app.id },
        data: { status: "approved", message: input.message ?? null, decidedAt: now, decidedBy: actor, approvedTenantId: tenantId },
      });
      await audit(tx, {
        tenantId,
        actorKind: "platform",
        actorId: actor,
        action: "application.approve",
        target: `application:${app.id}`,
        details: { planVersionId: version.id, trialDays },
        requestId: this.cls.getId(),
      });
      return applicationView(row);
    });
  }

  private decide(id: string, status: "docs_requested" | "rejected", message: string): Promise<ApplicationView> {
    this.assertDecider();
    const actor = this.cls.get("userId") ?? "";
    return this.platformDb.run(`applications.${status}`, async (tx) => {
      const app = await this.load(tx, id);
      if (!OPEN.includes(app.status as ApplicationStatus)) throw new AppError("version_conflict", "This application was already decided.");
      const row = await tx.shopApplication.update({ where: { id: app.id }, data: { status, message, decidedAt: new Date(), decidedBy: actor } });
      await audit(tx, { actorKind: "platform", actorId: actor, action: `application.${status}`, target: `application:${app.id}`, requestId: this.cls.getId() });
      return applicationView(row);
    });
  }

  private async load(tx: Tx, id: string) {
    const app = await tx.shopApplication.findUnique({ where: { id } });
    if (!app) throw new AppError("not_found", "Application not found.");
    return app;
  }

  private async assertNotReserved(tx: Tx, slug: string): Promise<void> {
    if (RESERVED.has(slug) || (await readSettings(tx)).reservedSlugs.includes(slug)) {
      throw new AppError("already_exists", "This shop address is reserved. Choose another.", [{ path: "slug", message: "reserved" }]);
    }
  }

  private async assertSlugFree(tx: Tx, slug: string, exceptApplicationId?: string): Promise<void> {
    const taken =
      (await tx.tenant.findUnique({ where: { slug }, select: { id: true } })) ??
      (await tx.shopApplication.findFirst({ where: { slug, status: { in: OPEN }, ...(exceptApplicationId ? { id: { not: exceptApplicationId } } : {}) }, select: { id: true } }));
    if (taken) throw new AppError("already_exists", "This shop address is taken. Choose another.", [{ path: "slug", message: "taken" }]);
  }

  private assertDecider(): void {
    if (!DECIDERS.has(this.cls.get("platformRole") ?? "")) throw new AppError("forbidden", "Your role can't decide applications.");
  }
}
