import { Resolver } from "node:dns/promises";
import { Inject, Injectable } from "@nestjs/common";
import { CourierHttp } from "../couriers/http.js";

/** What the internet says about a domain. A class of its own, so tests can answer instead. */
@Injectable()
export class DomainLookup {
  constructor(@Inject(CourierHttp) private readonly http: CourierHttp) {}

  private resolver(): Resolver {
    const r = new Resolver({ timeout: 4000, tries: 2 });
    // Public resolvers: the answer customers get, not one kept by this machine.
    r.setServers(["1.1.1.1", "8.8.8.8"]);
    return r;
  }
  async txt(name: string): Promise<string[]> {
    return (await this.resolver().resolveTxt(name).catch(() => [])).map((p) => p.join(""));
  }
  /** The name points to ours: by CNAME, or (a bare domain can't have one) by the same addresses. */
  async pointsTo(host: string, target: string): Promise<boolean> {
    const r = this.resolver();
    if ((await r.resolveCname(host).catch((): string[] => [])).some((c) => c.toLowerCase().replace(/\.$/, "") === target)) return true;
    const [a, b] = await Promise.all([r.resolve4(host).catch((): string[] => []), r.resolve4(target).catch((): string[] => [])]);
    return a.length > 0 && a.every((x) => b.includes(x));
  }
  /** Opens over https and is this shop: the certificate was issued and the visitor lands at the right place. */
  async serves(host: string, slug: string): Promise<boolean> {
    const a = await this.http.send({ method: "GET", url: `https://${host}/api/v1/store/resolve?host=${encodeURIComponent(host)}`, headers: {} }).catch(() => null);
    return a?.status === 200 && (a.json as { slug?: string } | undefined)?.slug === slug;
  }
}
