import { randomBytes } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { readHost, type DomainStatus } from "@devengine/core/storefront";
import type { StoreAdminDomain } from "@devengine/contracts/online-store";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { DomainLookup } from "./dns.js";

type Row = NonNullable<Awaited<ReturnType<Tx["storeDomain"]["findFirst"]>>>;
/** A live domain whose records vanished keeps working this many nightly checks: people move their DNS. */
const MISSES = 7;
export const domainView = (d: Row | null, env: Env): StoreAdminDomain | null => (d ? {
  hostname: d.hostname, status: d.status as DomainStatus, token: d.token, addedAt: d.addedAt.toISOString(), checkedAt: d.checkedAt?.toISOString() ?? null, checks: d.checks, problem: d.problem,
  records: [{ type: "CNAME", name: d.hostname, value: `stores.${env.STORE_DOMAIN}` }, { type: "TXT", name: `_devengine.${d.hostname}`, value: d.token }],
} : null);

/**
 * A shop's own domain (design §11.3). Two records prove it: a TXT with a code only this shop was given, and the name
 * pointing to us. Only then does the web server ask for a certificate, and only for names this answers yes to.
 */
@Injectable()
export class DomainsService {
  private readonly log = new Logger("Domains");
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(ENV) private readonly env: Env, @Inject(DomainLookup) private readonly dns: DomainLookup, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService) {}

  async add(who: Who, typed: string): Promise<StoreAdminDomain> {
    const r = readHost(typed, this.env.STORE_DOMAIN);
    if ("problem" in r) throw new AppError("validation_failed", r.problem, [{ path: "hostname", message: "invalid" }]);
    if (await this.shops.byDomain(r.host)) throw new AppError("already_exists", "This domain is connected to a shop already.", [{ path: "hostname", message: "taken" }]);
    return this.db.run(async (tx) => {
      if (await tx.storeDomain.count()) throw new AppError("already_exists", "Remove the domain you have first.");
      const d = await tx.storeDomain.create({ data: { tenantId: who.tenantId, hostname: r.host, token: `devengine-verify=${randomBytes(12).toString("hex")}` } });
      await auditAs(tx, who, "store.domain_add", `domain:${r.host}`);
      return domainView(d, this.env)!;
    });
  }
  async remove(who: Who): Promise<void> {
    await this.db.run(async (tx) => {
      const d = await tx.storeDomain.findFirst();
      if (!d) return;
      await tx.storeDomain.deleteMany({ where: { tenantId: who.tenantId } });
      await auditAs(tx, who, "store.domain_remove", `domain:${d.hostname}`);
    });
  }

  /** Looks at the records now. Every step that is done stays done unless the records are gone for days. */
  async check(tenantId: string, slug: string): Promise<StoreAdminDomain> {
    const d = await this.db.runAs(tenantId, (tx) => tx.storeDomain.findFirst());
    if (!d) throw new AppError("not_found", "Add a domain first.");
    const target = `stores.${this.env.STORE_DOMAIN}`;
    const [texts, points] = await Promise.all([this.dns.txt(`_devengine.${d.hostname}`), this.dns.pointsTo(d.hostname, target)]), proved = texts.includes(d.token);
    const was = d.status as DomainStatus, up = was === "live" || was === "ssl";
    let status: DomainStatus, problem: string | null = null, misses = 0;
    if (proved && points) status = was === "live" ? "live" : "ssl";
    else {
      problem = proved ? `The name doesn't point to ${target} yet.` : points ? "The TXT record isn't there yet, or has another value." : "Neither record can be seen yet.";
      misses = d.misses + 1;
      status = up && misses < MISSES ? was : up || was === "failed" ? "failed" : proved || points ? "verifying" : "pending_dns";
    }
    let row = await this.save(tenantId, d, { status, problem, misses });
    // Once the row says "ssl" the web server may get the certificate; it does so at the first visit, which is ours.
    if (row.status === "ssl" && (await this.dns.serves(d.hostname, slug))) row = await this.save(tenantId, row, { status: "live", problem: null, misses: 0 });
    return domainView(row, this.env)!;
  }

  private async save(tenantId: string, d: Row, to: { status: DomainStatus; problem: string | null; misses: number }): Promise<Row> {
    const write = (x: typeof to) => this.db.runAs(tenantId, async (tx) => {
      // Removed or replaced while we were looking: nothing to write.
      await tx.storeDomain.updateMany({ where: { tenantId, token: d.token }, data: { ...x, checks: { increment: to.status === "live" && d.status === "ssl" ? 0 : 1 }, checkedAt: new Date() } });
      const row = await tx.storeDomain.findFirst({ where: { token: d.token } });
      if (!row) throw new AppError("not_found", "This domain was removed.");
      return row;
    });
    try {
      return await write(to);
    } catch (e) {
      if (!isUniqueClash(e)) throw e;
      return write({ status: "failed", problem: "Another shop proved this domain first.", misses: 0 });
    }
  }

  /** domains.verify: what waits is looked at every ten minutes (for two weeks), what is live once a night. */
  async sweep(tenantId: string, nightly: boolean, now = new Date()): Promise<number> {
    const d = await this.db.runAs(tenantId, (tx) => tx.storeDomain.findFirst());
    if (!d || d.status === "failed" || (d.status === "live") !== nightly || (!nightly && now.getTime() - d.addedAt.getTime() > 14 * 86_400_000)) return 0;
    const state = await this.entitlements.load(tenantId);
    if (!state.effective.features.has("storefront.custom_domain")) return 0;
    const r = await this.check(tenantId, state.tenant.slug);
    if (r.status !== d.status) this.log.log({ tenantId, from: d.status, to: r.status }, "domain moved");
    return 1;
  }

  /** Caddy asks before it gets a certificate: yes only for names that belong to a shop here, so nobody can make us ask for others. */
  async mayHaveCertificate(host: string): Promise<boolean> {
    const h = host.trim().toLowerCase().replace(/\.$/, ""), ours = `.${this.env.STORE_DOMAIN}`;
    if (h === this.env.STORE_DOMAIN || h.endsWith(ours)) {
      const slug = h.slice(0, -ours.length);
      return /^[a-z0-9-]+$/.test(slug) && (await this.shops.idOf(slug)) !== null;
    }
    const d = await this.shops.byDomain(h);
    return !!d && (await this.entitlements.load(d.tenantId)).effective.features.has("storefront.custom_domain");
  }
}
