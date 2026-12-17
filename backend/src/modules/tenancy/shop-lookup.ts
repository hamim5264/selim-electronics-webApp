import { Inject, Injectable } from "@nestjs/common";
import { AuthDb } from "../../db/auth-db.js";

/** Finds a shop by its address for public pages (the website, statements, tracking). The shop's own data is read as that shop, so RLS stays on. */
@Injectable()
export class ShopLookup {
  constructor(@Inject(AuthDb) private readonly authDb: AuthDb) {}

  async idOf(slug: string): Promise<string | null> {
    return (await this.authDb.run((tx) => tx.tenant.findUnique({ where: { slug: slug.toLowerCase() }, select: { id: true } })))?.id ?? null;
  }

  /** The shop whose own domain this is: only once its records proved it. */
  async byDomain(hostname: string): Promise<{ tenantId: string; slug: string } | null> {
    return this.authDb.run(async (tx) => {
      const d = await tx.storeDomain.findFirst({ where: { hostname: hostname.toLowerCase(), status: { in: ["ssl", "live"] } }, select: { tenantId: true } });
      const t = d && (await tx.tenant.findUnique({ where: { id: d.tenantId }, select: { slug: true } }));
      return d && t ? { tenantId: d.tenantId, slug: t.slug } : null;
    });
  }

  /** The shop the payment gateway reports to with this address. */
  async byGateway(token: string): Promise<string | null> {
    return (await this.authDb.run((tx) => tx.paymentGateway.findUnique({ where: { hookToken: token }, select: { tenantId: true } })))?.tenantId ?? null;
  }

  /** The shop whose WhatsApp number Meta reports about with this address. */
  async byWhatsapp(token: string): Promise<string | null> {
    return (await this.authDb.run((tx) => tx.whatsappAccount.findUnique({ where: { hookToken: token }, select: { tenantId: true } })))?.tenantId ?? null;
  }

  /** The shop and courier a webhook address belongs to. */
  byHook(token: string): Promise<{ tenantId: string; courier: string } | null> {
    return this.authDb.run((tx) => tx.courierAccount.findUnique({ where: { hookToken: token }, select: { tenantId: true, courier: true } }));
  }

  /** Every shop this person works at, oldest first. */
  ofUser(userId: string) {
    return this.authDb.run((tx) => tx.tenantMember.findMany({ where: { userId, status: "active" }, include: { tenant: { select: { slug: true, nameEn: true, nameBn: true, logoKey: true } }, user: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: 50 }));
  }

  /** The name and pictures of a shop, for the app a phone installs. */
  card(slug: string) {
    return this.authDb.run((tx) => tx.tenant.findFirst({ where: { slug: slug.toLowerCase() }, select: { slug: true, nameEn: true, nameBn: true, defaultLang: true, logoKey: true, faviconKey: true, status: true } }));
  }

  /** Shops with a webhook that should go out now. */
  async webhooksDue(now: Date): Promise<string[]> {
    return (await this.authDb.run((tx) => tx.webhookDelivery.findMany({ where: { status: "waiting", nextTryAt: { lte: now } }, distinct: ["tenantId"], select: { tenantId: true }, take: 1000 }))).map((d) => d.tenantId);
  }

  /** The shop an API key belongs to, by the hash of the key. */
  byApiKey(keyHash: string): Promise<{ id: string; tenantId: string; name: string; scopes: string[]; lastUsedAt: Date | null } | null> {
    return this.authDb.run((tx) => tx.apiKey.findFirst({ where: { keyHash, revokedAt: null }, select: { id: true, tenantId: true, name: true, scopes: true, lastUsedAt: true } }));
  }
}
