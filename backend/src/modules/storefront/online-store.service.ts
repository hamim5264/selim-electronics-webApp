import { Inject, Injectable } from "@nestjs/common";
import { accessFor, designIssues, designItems, keepsLive, type DesignRule, type DesignRules } from "@devengine/core/designs";
import { defaultAboutPage, defaultMenus, defaultStoreSettings, type StoreSettings, type ThemeDoc } from "@devengine/core/storefront";
import { businessOf } from "@devengine/core/business";
import { defaultThemeDoc, keepsDesign, themeForVertical } from "@devengine/core/themes";
import { dhakaDay } from "@devengine/core/time";
import type { DraftInput, MenusInput, StoreAdminPage, StoreAdminView, StorePageInput, StorePreview, StoreStats } from "@devengine/contracts/online-store";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { gatewayView } from "../payments/payments.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import type { TenantState } from "../tenancy/entitlements.service.js";
import { publicUrl } from "../tenancy/store-reader.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { shelfOf } from "./catalogue.js";
import { domainView } from "./domains.service.js";
import { StoreService } from "./store.service.js";

type Row = NonNullable<Awaited<ReturnType<Tx["storefront"]["findFirst"]>>>;
const DAY = 86_400_000, VERSIONS = 20, MAX_PAGES = 100;
const json = (v: unknown) => v as JsonInput;
export async function readDesignRules(tx: Tx): Promise<DesignRules> {
  const out: DesignRules = {};
  for (const r of await tx.designItem.findMany()) ((out[r.kind as keyof DesignRules] ??= {}) as Record<string, DesignRule>)[r.key] = r.rule as unknown as DesignRule;
  return out;
}

/** The shop's side of its website: theme, pages, menus and settings. */
@Injectable()
export class OnlineStoreService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(StoreService) private readonly store: StoreService, @Inject(ENV) private readonly env: Env) {}

  view(who: Who, state: TenantState): Promise<StoreAdminView> {
    return this.db.run((tx) => this.read(tx, who, state));
  }

  private async read(tx: Tx, who: Who, state: TenantState): Promise<StoreAdminView> {
    const s = await this.row(tx, who, state), versions = await tx.themeVersion.findMany({ orderBy: { id: "desc" }, take: VERSIONS });
    const { rules, planId, planIds } = await this.designs(tx, who, state);
    return {
      status: s.status as "draft" | "live", settings: s.settings as StoreSettings, draft: s.draft as ThemeDoc, draftSavedAt: s.draftSavedAt?.toISOString() ?? null, draftVersion: s.draftVersion, published: s.published as ThemeDoc | null,
      versions: versions.map((v) => ({ id: v.id, at: v.at.toISOString(), by: v.byName, note: v.note ?? undefined, themeKey: (v.doc as ThemeDoc).themeKey })), pages: (await tx.storePage.findMany({ orderBy: { id: "asc" } })).map(pageView), menus: s.menus as StoreAdminView["menus"],
      domain: domainView(await tx.storeDomain.findFirst(), this.env), designs: { planId, planIds, rules }, gateway: gatewayView(await tx.paymentGateway.findFirst()), url: await publicUrl(tx, this.env, who.has, state.tenant.slug),
    };
  }

  /** Made the first time somebody opens the online store, with what suits the shop's trade. */
  private async row(tx: Tx, who: Who, state: TenantState, lock = false): Promise<Row> {
    if (lock) await tx.$queryRaw`select tenant_id from storefronts where tenant_id = ${who.tenantId}::uuid for update`;
    const have = await tx.storefront.findFirst();
    if (have) return have;
    const b = (await readSettings(tx, who.tenantId)).business.value, { kind } = businessOf(state.tenant.vertical), draft = defaultThemeDoc(themeForVertical(state.tenant.vertical), b.nameEn);
    const { count } = await tx.storefront.createMany({ data: [{ tenantId: who.tenantId, settings: json(defaultStoreSettings(b, kind)), menus: json(defaultMenus()), draft: json(draft) }], skipDuplicates: true });
    if (count) {
      await tx.storePage.createMany({ data: [{ id: newId(), tenantId: who.tenantId, ...defaultAboutPage(b.nameEn, kind) }], skipDuplicates: true });
      await this.status(tx, who, draft, false);
    }
    return lock ? this.row(tx, who, state, true) : tx.storefront.findFirstOrThrow();
  }
  /** What Super Admin sees: which design, and whether it's live. */
  private async status(tx: Tx, who: Who, d: ThemeDoc, live: boolean): Promise<void> {
    const data = { live, theme: d.themeKey, template: d.templateKey ?? null, palette: d.paletteKey ?? null };
    await tx.storeStatus.upsert({ where: { tenantId: who.tenantId }, create: { tenantId: who.tenantId, ...data }, update: data });
  }
  private async designs(tx: Tx, who: Who, state: TenantState) {
    const rules = await readDesignRules(tx), planIds = state.catalog.plans.map((p) => p.id), planId = state.catalog.versions.find((v) => v.id === state.tenant.planVersionId)?.planId ?? "";
    return { rules, planIds, planId, access: accessFor(rules, planIds, { planId, tenantId: who.tenantId }) };
  }

  // ── theme ─────────────────────────────────────────────────────────────────────────────
  saveDraft(who: Who, state: TenantState, i: DraftInput): Promise<StoreAdminView> {
    return this.change(who, state, async (tx, s) => {
      if (s.draftVersion !== i.seen) throw new AppError("version_conflict", "Somebody else changed the theme. Open the editor again.", { version: s.draftVersion });
      const old = s.draft as ThemeDoc;
      if (!who.has("storefront.builder") && !keepsDesign(old, i.doc as ThemeDoc)) throw new AppError("feature_locked", "Adding, moving and removing sections needs the store builder.", { feature: "storefront.builder" });
      await tx.storefront.update({ where: { tenantId: who.tenantId }, data: { draft: json(i.doc), draftSavedAt: new Date(), draftVersion: { increment: 1 } } });
    });
  }

  publish(who: Who, state: TenantState, note: string | undefined): Promise<StoreAdminView> {
    return this.change(who, state, (tx, s) => this.golive(tx, who, state, s, s.draft as ThemeDoc, note ?? null, "store.publish"));
  }
  restore(who: Who, state: TenantState, versionId: string): Promise<StoreAdminView> {
    return this.change(who, state, async (tx, s) => {
      const v = await tx.themeVersion.findFirst({ where: { id: versionId } });
      if (!v) throw new AppError("not_found", "Version not found.");
      await this.golive(tx, who, state, s, v.doc as ThemeDoc, `Restored the ${dhakaDay(v.at)} version`, "store.rollback");
    });
  }
  private async golive(tx: Tx, who: Who, state: TenantState, s: Row, doc: ThemeDoc, note: string | null, action: string): Promise<void> {
    const { access } = await this.designs(tx, who, state), issues = designIssues(doc, keepsLive(access, s.published as ThemeDoc | null, who.tenantId));
    if (issues.length) {
      const plans = (i: (typeof issues)[number]) => state.catalog.plans.filter((p) => access.rule(i.kind, i.key).planIds.includes(p.id) && p.visibility === "public").map((p) => p.nameEn);
      const name = (i: (typeof issues)[number]) => designItems(i.kind).find((x) => x.key === i.key)?.name ?? i.key;
      const first = issues[0], from = plans(first);
      throw new AppError("feature_locked", `The ${first.kind} "${name(first)}" isn't in your plan${from.length ? `: it comes with ${from.join(", ")}` : ""}. Choose another one to publish.`, { designs: issues.map((i) => ({ ...i, name: name(i), plans: plans(i) })) });
    }
    await tx.storefront.update({ where: { tenantId: who.tenantId }, data: { status: "live", published: json(doc), draft: json(doc), draftVersion: { increment: 1 } } });
    await tx.themeVersion.create({ data: { id: newId(), tenantId: who.tenantId, doc: json(doc), note, byName: who.name } });
    await this.status(tx, who, doc, true);
    await auditAs(tx, who, action, "store:theme", { theme: doc.themeKey, ...(note ? { note } : {}) });
  }
  unpublish(who: Who, state: TenantState): Promise<StoreAdminView> {
    return this.change(who, state, async (tx, s) => {
      if (s.status === "draft") return;
      await tx.storefront.update({ where: { tenantId: who.tenantId }, data: { status: "draft" } });
      await this.status(tx, who, s.published as ThemeDoc, false);
      await auditAs(tx, who, "store.unpublish", "store");
    });
  }
  preview(who: Who, doc: ThemeDoc): Promise<StorePreview> {
    return this.db.run(async (tx) => ({ sections: await this.store.sections(tx, await shelfOf(tx, who, await readSettings(tx, who.tenantId)), doc.home) }));
  }

  // ── settings, menus, pages ────────────────────────────────────────────────────────────
  saveSettings(who: Who, state: TenantState, settings: StoreSettings): Promise<StoreAdminView> {
    return this.change(who, state, async (tx) => {
      await tx.storefront.update({ where: { tenantId: who.tenantId }, data: { settings: json(settings) } });
      await auditAs(tx, who, "store.settings", "store");
    });
  }
  saveMenus(who: Who, state: TenantState, menus: MenusInput): Promise<StoreAdminView> {
    return this.change(who, state, async (tx) => void (await tx.storefront.update({ where: { tenantId: who.tenantId }, data: { menus: json(menus) } })));
  }
  async savePage(who: Who, state: TenantState, id: string, p: StorePageInput): Promise<StoreAdminView> {
    try {
      return await this.change(who, state, async (tx) => {
        const { count } = await tx.storePage.updateMany({ where: { id }, data: p });
        if (count) return;
        if ((await tx.storePage.count()) >= MAX_PAGES) throw new AppError("validation_failed", `A store can have ${MAX_PAGES} pages.`);
        await tx.storePage.create({ data: { id, tenantId: who.tenantId, ...p } });
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "Another page uses that link.", [{ path: "slug", message: "taken" }]);
      throw e;
    }
  }
  removePage(who: Who, state: TenantState, id: string): Promise<StoreAdminView> {
    return this.change(who, state, async (tx) => void (await tx.storePage.deleteMany({ where: { id } })));
  }

  /** What really happened on the website in the last 14 days. */
  stats(now = new Date()): Promise<StoreStats> {
    return this.db.run(async (tx) => {
      const days = Array.from({ length: 14 }, (_, i) => dhakaDay(new Date(now.getTime() - (13 - i) * DAY))), since = new Date(`${days[0]}T00:00:00+06:00`);
      const rows = new Map((await tx.storeVisit.findMany({ where: { day: { gte: new Date(`${days[0]}T00:00:00Z`) } } })).map((v) => [v.day.toISOString().slice(0, 10), v.visits])), at = { source: "storefront", createdAt: { gte: since } };
      const sales = await tx.order.aggregate({ where: { ...at, status: { notIn: ["cancelled", "pending_payment"] } }, _sum: { total: true } });
      const [{ n }] = await tx.$queryRaw<{ n: number }[]>`select count(*)::int as n from products p where online_published and archived_at is null and parent_id is null and (kind <> 'variant_parent' or exists (select 1 from products c where c.parent_id = p.id and c.archived_at is null))`;
      return { visits: days.map((day) => ({ day, visits: rows.get(day) ?? 0 })), orders: await tx.order.count({ where: at }), sales: Number(sales._sum.total ?? 0), products: n, zones: await tx.deliveryZone.count() };
    });
  }

  private change(who: Who, state: TenantState, f: (tx: Tx, s: Row) => Promise<void>): Promise<StoreAdminView> {
    return this.db.run(async (tx) => {
      await f(tx, await this.row(tx, who, state, true));
      return this.read(tx, who, state);
    });
  }
}

const pageView = (p: { id: string; slug: string; title: string; titleBn: string | null; body: string; published: boolean; updatedAt: Date }): StoreAdminPage => ({ id: p.id, slug: p.slug, title: p.title, titleBn: p.titleBn ?? undefined, body: p.body, published: p.published, updatedAt: p.updatedAt.toISOString() });
