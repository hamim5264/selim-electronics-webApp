import { Controller, Get, Header, Inject } from "@nestjs/common";
import { contactOf, type SiteView } from "@devengine/contracts/site";
import { Public } from "../../common/auth/public.decorator.js";
import { ENV, storeUrl, type Env } from "../../config/env.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings } from "../../db/settings.js";
import type { BrandView } from "@devengine/contracts/pictures";
import { adRuns, type PlatformSettings } from "@devengine/contracts/settings";
import { dhakaDay } from "@devengine/core/time";
import { mediaUrl } from "../../storage/media-url.js";

export const brandView = (s: PlatformSettings): BrandView => ({ name: s.general.name, logo: mediaUrl(s.branding.logo), logoDark: mediaUrl(s.branding.logoDark), icon: mediaUrl(s.branding.icon) });

/** DevEngine's own landing page: the words from Super Admin, and the featured shops whose website is live. */
@Controller("site")
export class SiteController {
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(ENV) private readonly env: Env) {}

  @Public()
  @Get()
  @Header("cache-control", "public, max-age=30")
  async get(): Promise<SiteView> {
    return this.db.run("site.read", async (tx) => {
      const settings = await readSettings(tx), { featured, customerApps, ads, ...content } = settings.content, today = dhakaDay(new Date());
      const live = featured.length ? await tx.tenant.findMany({ where: { id: { in: featured }, status: { in: ["active", "trialing", "past_due"] }, storeStatus: { live: true } }, select: { id: true, nameEn: true, slug: true, vertical: true } }) : [];
      return {
        brand: brandView(settings), content, contact: contactOf(settings.general),
        customerApps: content.show.customerApps ? customerApps.filter((a) => a.on).map(({ name, by, text, playUrl, appleUrl, icon, shot }) => ({ name, by, text, playUrl, appleUrl, icon: mediaUrl(icon), shot: mediaUrl(shot) })) : [],
        ads: content.show.ads ? ads.filter((a) => adRuns(a, today)).map(({ title, text, look, button, href, place, image }) => ({ title, text, look, button, href, place, image: mediaUrl(image) })) : [],
        shops: featured.flatMap((id) => live.filter((t) => t.id === id)).map((t) => ({ name: t.nameEn, slug: t.slug, vertical: t.vertical, url: storeUrl(this.env, t.slug) })),
      };
    });
  }
}
