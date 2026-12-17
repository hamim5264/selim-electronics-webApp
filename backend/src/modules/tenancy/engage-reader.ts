import { Inject, Injectable } from "@nestjs/common";
import type { ContextResponse } from "@devengine/contracts/context";
import type { AnnouncementInput, AnnouncementView, ShopAnnouncement } from "@devengine/contracts/engage";
import { audienceMatches, flagIsOn } from "@devengine/core/platform/rules";
import { TenantDb } from "../../db/tenant-db.js";
import type { TenantState } from "./entitlements.service.js";

type Row = {
  id: string; kind: string; tone: string; titleEn: string; titleBn: string; bodyEn: string; bodyBn: string; ctaLabel: string | null;
  ctaUrl: string | null; target: unknown; startsAt: Date; endsAt: Date | null; createdAt: Date; createdByName: string;
};
export const announcementTarget = (a: { target: unknown }) => a.target as AnnouncementInput["target"];
const shopView = (a: Row): ShopAnnouncement => ({
  id: a.id, kind: a.kind as ShopAnnouncement["kind"], tone: a.tone as ShopAnnouncement["tone"], titleEn: a.titleEn, titleBn: a.titleBn,
  bodyEn: a.bodyEn, bodyBn: a.bodyBn, ctaLabel: a.ctaLabel, ctaUrl: a.ctaUrl, startsAt: a.startsAt.toISOString(), endsAt: a.endsAt?.toISOString() ?? null,
});
export const announcementView = (a: Row): AnnouncementView => ({ ...shopView(a), target: announcementTarget(a), createdAt: a.createdAt.toISOString(), createdBy: a.createdByName });

/** The feature flags and announcements that reach one shop, for /context. */
@Injectable()
export class EngageReader {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  forShop(state: TenantState, now = new Date()): Promise<Pick<ContextResponse, "flags" | "announcements">> {
    const t = state.tenant;
    const shop = {
      id: t.id, planId: state.catalog.versions.find((v) => v.id === t.planVersionId)?.planId ?? "", vertical: t.vertical, status: t.status, district: t.district ?? "",
    };
    return this.db.run(async (tx) => {
      const flags = await tx.featureFlag.findMany({ where: { mode: { not: "off" } }, orderBy: { key: "asc" } });
      const live = await tx.announcement.findMany({
        where: { archivedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        orderBy: { startsAt: "desc" }, take: 100,
      });
      return {
        flags: flags.filter((f) => flagIsOn(f, t.id)).map((f) => f.key),
        announcements: live.filter((a) => audienceMatches(announcementTarget(a), shop)).map(shopView),
      };
    });
  }
}
