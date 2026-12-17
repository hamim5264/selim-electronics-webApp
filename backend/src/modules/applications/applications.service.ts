import { Inject, Injectable } from "@nestjs/common";
import type { ApplicationInput, ApplicationReply, ApplicationStatus, ApplicationView, ApproveInput, SignupRules } from "@devengine/contracts/applications";
import { addCycle } from "@devengine/core/platform/billing";
import type { PeopleTemplateId } from "@devengine/core/platform/messages";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { isUuid, newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { setUpShop } from "../../db/new-shop.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings } from "../../db/settings.js";
import { setUsage } from "../../db/usage.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { PeopleMessages, deliveryView } from "../outbox/people-messages.js";
import { APPLICATION_PARTS, applicationView, findApplication } from "./application-view.js";
import { brandShort } from "../../common/brand.js";

/** Addresses that would collide with app routes or look official. */
/** Always reserved (routes of the app itself); Super Admin adds more in Settings → Reserved slugs. */
const RESERVED = new Set(["invite", "admin", "api", "app", "auth", "workspace", "platform", "pricing", "login", "signin", "signup", "register", "help", "support", "devengine", "www", "static", "assets"]);

const FIRST_BILL_DAYS = 3;
const OPEN: ApplicationStatus[] = ["pending", "docs_requested"];
/** Where an applicant sees their application. */
const STATUS_PAGE = "/signup";
type AppRow = NonNullable<Awaited<ReturnType<typeof findApplication>>>;

@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(AuthDb) private readonly authDb: AuthDb,
    @Inject(PlatformDb) private readonly platformDb: PlatformDb,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(PeopleMessages) private readonly people: PeopleMessages,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  // ── the applicant ───────────────────────────────────────────────────────────────────

  /** May shops apply now, and which papers they send (Super Admin → Settings → Sign-ups). */
  async rules(): Promise<SignupRules> {
    const { signup } = await this.authDb.run((tx) => readSettings(tx));
    return { open: signup.open, note: signup.open ? "" : signup.closedNote, docs: signup.docs };
  }

  async submit(input: ApplicationInput): Promise<ApplicationView> {
    const userId = this.cls.get("userId");
    if (!userId) throw new AppError("unauthenticated", "Please sign in.");
    const { view, message } = await this.authDb.run(async (tx) => {
      const { signup } = await readSettings(tx);
      if (!signup.open) throw new AppError("forbidden", signup.closedNote || "We aren't taking new shops right now. Please come back later.", { reason: "signup_closed" });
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
        include: APPLICATION_PARTS,
      });
      await audit(tx, { actorKind: "user", actorId: userId, action: "application.submit", target: `application:${row.id}`, requestId: this.cls.getId() });
      const message = await this.people.write(tx, { userId, template: "app_received", vars: { owner: input.ownerName, shop: input.businessName }, link: STATUS_PAGE, applicationId: row.id });
      return { view: applicationView(row), message };
    });
    this.people.soon(message);
    return view;
  }

  /** The applicant's answer to "send us this": words, papers, or both. It goes back into the queue. */
  async reply(id: string, input: ApplicationReply): Promise<ApplicationView> {
    const userId = this.cls.get("userId");
    if (!userId) throw new AppError("unauthenticated", "Please sign in.");
    await this.limiter.hit(`application-reply:${userId}`, 20, 3600);
    return this.authDb.run(async (tx) => {
      const app = await findApplication(tx, id);
      if (!app || app.userId !== userId) throw new AppError("not_found", "Application not found.");
      if (!OPEN.includes(app.status as ApplicationStatus)) throw new AppError("version_conflict", "This application was already decided.");
      const asked = app.status === "docs_requested", papers = app.files.filter((f) => asked && app.decidedAt && f.createdAt > app.decidedAt).length;
      if (!input.body && !papers) throw new AppError("validation_failed", asked ? "Write an answer or add the papers we asked for." : "Write a message.", [{ path: "body", message: "required" }]);
      await this.say(tx, id, "applicant", app.ownerName, input.body || `Sent ${papers} ${papers === 1 ? "document" : "documents"}.`);
      if (asked) await tx.shopApplication.update({ where: { id }, data: { status: "pending", message: null, decidedAt: null, decidedBy: null } });
      await audit(tx, { actorKind: "user", actorId: userId, action: "application.reply", target: `application:${id}`, details: { papers }, requestId: this.cls.getId() });
      return applicationView((await findApplication(tx, id))!);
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
      this.reviews(tx, await tx.shopApplication.findMany({ where: status ? { status } : {}, include: APPLICATION_PARTS, orderBy: { submittedAt: "desc" }, take: 500 })),
    );
  }

  get(id: string): Promise<ApplicationView> {
    return this.platformDb.run("applications.get", async (tx) => (await this.reviews(tx, [await this.load(tx, id)]))[0]);
  }

  setChecklist(id: string, checklist: Record<string, unknown>): Promise<ApplicationView> {
    this.assertDecider();
    return this.platformDb.run("applications.checklist", async (tx) => {
      const app = await this.load(tx, id);
      const row = await tx.shopApplication.update({ where: { id: app.id }, data: { checklist: checklist as JsonInput }, include: APPLICATION_PARTS });
      return (await this.reviews(tx, [row]))[0];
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
  async approve(id: string, input: ApproveInput): Promise<ApplicationView> {
    this.assertDecider();
    const actor = this.cls.get("userId") ?? "";
    const { view, message } = await this.platformDb.run("applications.approve", async (tx) => {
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
          // Without a trial the first bill comes at once and gives a few days to pay; the paid period starts after them.
          currentPeriodEnd: trialDays > 0 ? null : version.priceMonth > 0n ? new Date(now.getTime() + FIRST_BILL_DAYS * 86_400_000) : addCycle(now, "month"),
        },
      });
      await tx.branch.create({ data: { id: newId(), tenantId, code: "MAIN", nameEn: "Main Store", nameBn: "মূল দোকান" } });
      await tx.tenantMember.create({ data: { id: newId(), tenantId, userId: app.userId, roleId: "role_owner", isOwner: true } });
      await setUpShop(tx, tenantId);
      await setUsage(tx, tenantId, "limit.staff", 1);
      await setUsage(tx, tenantId, "limit.branches", 1);
      await setUsage(tx, tenantId, "limit.registers", 1);
      await tx.subscriptionEvent.create({
        data: { id: newId(), tenantId, fromStatus: null, toStatus: status, reason: "Application approved", actor: `platform:${actor}` },
      });
      if (input.message) await this.say(tx, app.id, "staff", await this.myName(tx), input.message);
      await tx.shopApplication.update({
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
      return this.tell(tx, app, "app_approved", "", `/${app.slug}/login`, tenantId);
    });
    this.people.soon(message);
    return view;
  }

  private async decide(id: string, status: "docs_requested" | "rejected", message: string): Promise<ApplicationView> {
    this.assertDecider();
    const actor = this.cls.get("userId") ?? "";
    const { view, message: sent } = await this.platformDb.run(`applications.${status}`, async (tx) => {
      const app = await this.load(tx, id);
      if (!OPEN.includes(app.status as ApplicationStatus)) throw new AppError("version_conflict", "This application was already decided.");
      await this.say(tx, app.id, "staff", await this.myName(tx), message);
      await tx.shopApplication.update({ where: { id: app.id }, data: { status, message, decidedAt: new Date(), decidedBy: actor } });
      await audit(tx, { actorKind: "platform", actorId: actor, action: `application.${status}`, target: `application:${app.id}`, requestId: this.cls.getId() });
      return this.tell(tx, app, status === "rejected" ? "app_rejected" : "app_docs", message, STATUS_PAGE);
    });
    this.people.soon(sent);
    return view;
  }

  /** Writes the SMS and email about a decision, and returns the application as it is now. */
  private async tell(tx: Tx, app: AppRow, template: PeopleTemplateId, message: string, link: string, shopId?: string): Promise<{ view: ApplicationView; message: string }> {
    const id = await this.people.write(tx, { userId: app.userId, template, vars: { owner: app.ownerName, shop: app.businessName, message }, link, applicationId: app.id, shopId });
    return { view: (await this.reviews(tx, [await this.load(tx, app.id)]))[0], message: id };
  }

  /** The reviewer's view: who decided, and what reached the applicant. */
  private async reviews(tx: Tx, rows: AppRow[]): Promise<ApplicationView[]> {
    const ids = [...new Set(rows.flatMap((r) => (r.decidedBy && isUuid(r.decidedBy) ? [r.decidedBy] : [])))];
    const names = new Map((ids.length ? await tx.platformUser.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
    const sent = rows.length ? await tx.platformMessage.findMany({ where: { applicationId: { in: rows.map((r) => r.id) } }, orderBy: { createdAt: "asc" } }) : [];
    return rows.map((r) => applicationView(r, { decidedBy: r.decidedBy ? (names.get(r.decidedBy) ?? brandShort()) : null, sent: sent.filter((m) => m.applicationId === r.id).map(deliveryView) }));
  }

  private async say(tx: Tx, applicationId: string, side: "staff" | "applicant", authorName: string, body: string): Promise<void> {
    await tx.applicationMessage.createMany({ data: { id: newId(), applicationId, side, authorName, body, at: new Date() } });
  }

  private async myName(tx: Tx): Promise<string> {
    return (await tx.platformUser.findUnique({ where: { id: this.cls.get("userId") ?? "" }, select: { name: true } }))?.name ?? brandShort();
  }

  private async load(tx: Tx, id: string) {
    const app = await findApplication(tx, id);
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
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", "applications.decide")) throw new AppError("forbidden", "Your role can't decide applications.");
  }
}
