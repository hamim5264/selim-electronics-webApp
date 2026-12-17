import { Inject, Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import { mergeMap, type Observable } from "rxjs";
import { ENV, type Env } from "../../config/env.js";
import type { TenantRequest } from "../tenancy/tenant.guard.js";

/**
 * The storefront server keeps a shop's pages for a minute. After the shop changes its website they are dropped, so
 * "View store" shows the change at once. If that server can't be reached, the pages are new within the minute anyway.
 */
@Injectable()
export class StoreCache implements NestInterceptor {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async drop(slug: string): Promise<void> {
    if (!this.env.STOREFRONT_INTERNAL_URL) return;
    await fetch(new URL("/api/revalidate", this.env.STOREFRONT_INTERNAL_URL), {
      method: "POST", headers: { "content-type": "application/json", ...(this.env.STOREFRONT_KEY ? { "x-storefront-key": this.env.STOREFRONT_KEY } : {}) }, body: JSON.stringify({ slug }), signal: AbortSignal.timeout(2_000),
    }).catch(() => undefined);
  }

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<TenantRequest>();
    if (req.method === "GET" || req.path.endsWith("/preview") || /\/enquiries\//.test(req.path)) return next.handle();
    return next.handle().pipe(mergeMap(async (out: unknown) => { await this.drop(req.tenantState!.tenant.slug); return out; }));
  }
}
