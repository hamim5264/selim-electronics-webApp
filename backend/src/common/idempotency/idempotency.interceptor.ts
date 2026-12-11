import { createHash } from "node:crypto";
import { type CallHandler, type ExecutionContext, Inject, Injectable, type NestInterceptor, UseInterceptors, applyDecorators } from "@nestjs/common";
import type { Request, Response } from "express";
import { ClsService } from "nestjs-cls";
import { type Observable, catchError, from, mergeMap, of } from "rxjs";
import { findKey, saveResponse, type IdemClaim, type StoredKey } from "../../db/idempotency.js";
import { TenantDb } from "../../db/tenant-db.js";
import type { RequestContext } from "../context/request-context.js";
import { AppError } from "../errors/app-error.js";

/** A finished first attempt whose response was never saved (crash) counts as done after this. */
const IN_PROGRESS_MS = 30_000;

const hashOf = (req: Request) =>
  createHash("sha256").update(`${req.method}\n${req.baseUrl}${req.path}\n${JSON.stringify(req.body ?? null)}`).digest("hex");

/**
 * `Idempotency-Key` for money and stock POSTs (design §7.4, AGENTS.md §3.8). Same key + same
 * request → the first response again, without running anything twice. Same key, different
 * request → 422 idempotency_mismatch. Still running → 409 idempotency_in_progress.
 * Must run after TenantGuard (shop routes), which @Idempotent() on a @TenantRoute() does.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const key = String(req.headers["idempotency-key"] ?? "").trim();
    if (key.length < 8 || key.length > 200) {
      throw new AppError("validation_failed", "Send an Idempotency-Key header (8–200 characters) with this request.", [{ path: "Idempotency-Key", message: "required" }]);
    }
    const claim: IdemClaim = { key, hash: hashOf(req), method: req.method, path: `${req.baseUrl}${req.path}` };

    const existing = await this.db.runPlain((tx) => findKey(tx, key));
    if (existing) return of(this.replay(existing, claim, res));

    this.cls.set("idem", claim);
    return next.handle().pipe(
      mergeMap(async (body) => {
        if (claim.claimedId) {
          const id = claim.claimedId;
          await this.db.runPlain((tx) => saveResponse(tx, id, res.statusCode, body));
        }
        return body;
      }),
      catchError((e: unknown) => {
        if (!(e instanceof AppError && e.code === "idempotency_in_progress")) throw e;
        // Lost the race to a parallel request with the same key: answer as it did, if it finished.
        return from(this.db.runPlain((tx) => findKey(tx, key))).pipe(
          mergeMap((again) => {
            if (!again) throw e;
            return of(this.replay(again, claim, res));
          }),
        );
      }),
    );
  }

  private replay(stored: StoredKey, claim: IdemClaim, res: Response): unknown {
    if (stored.requestHash !== claim.hash) {
      throw new AppError("idempotency_mismatch", "This Idempotency-Key was already used for a different request.");
    }
    res.setHeader("idempotent-replayed", "true");
    if (stored.responseStatus === null) {
      if (Date.now() - stored.createdAt.getTime() < IN_PROGRESS_MS) {
        throw new AppError("idempotency_in_progress", "This request is still being processed. Try again in a moment.");
      }
      res.status(200);
      return { replayed: true };
    }
    res.status(stored.responseStatus);
    return stored.responseBody ?? undefined;
  }
}

/** Marks a shop POST as idempotent: it then needs the Idempotency-Key header. */
export const Idempotent = () => applyDecorators(UseInterceptors(IdempotencyInterceptor));
