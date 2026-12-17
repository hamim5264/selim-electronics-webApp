import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Inject, Logger } from "@nestjs/common";
import * as Sentry from "@sentry/nestjs";
import type { ErrorBody, ErrorCode } from "@devengine/contracts/errors";
import type { Request, Response } from "express";
import { ClsService } from "nestjs-cls";
import { ZodError } from "zod";
import { AppError } from "./app-error.js";
import { noteProblem } from "./problems.js";

const HTTP_CODE: Record<number, ErrorCode> = {
  400: "validation_failed",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  405: "not_found",
  409: "version_conflict",
  413: "validation_failed",
  415: "validation_failed",
  422: "validation_failed",
  429: "rate_limited",
  503: "unavailable",
};

/** The route, not the address: an address can hold a name or a token. */
const placeOf = (req: Request): string => `${req.method} ${typeof req.route?.path === "string" ? req.route.path.replace(/^\/api\/v1/, "") : "(unknown address)"}`;

/** Turns every thrown thing into `{ error: { code, message, details?, requestId } }`. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger("Errors");

  constructor(@Inject(ClsService) private readonly cls: ClsService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = (this.cls.isActive() ? this.cls.getId() : undefined) ?? "none";
    const { status, code, message, details } = this.describe(exception);

    if (status >= 500) {
      this.log.error({ err: exception, requestId }, "unhandled error");
      noteProblem({ source: "server", place: placeOf(host.switchToHttp().getRequest<Request>()), err: exception, tenantId: this.cls.isActive() ? this.cls.get("tenantId") : undefined, requestId });
      Sentry.captureException(exception, { tags: { requestId, tenantId: this.cls.isActive() ? this.cls.get("tenantId") : undefined } });
    }

    const body: ErrorBody = { error: { code, message, requestId, ...(details === undefined ? {} : { details }) } };
    res.status(status).json(body);
  }

  private describe(e: unknown): { status: number; code: ErrorCode; message: string; details?: unknown } {
    if (e instanceof AppError) return { status: e.status, code: e.code, message: e.message, details: e.details };
    if (e instanceof ZodError) {
      return {
        status: 400,
        code: "validation_failed",
        message: "Some fields are missing or invalid.",
        details: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      };
    }
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const code = HTTP_CODE[status] ?? (status >= 500 ? "internal" : "validation_failed");
      return { status, code, message: status >= 500 ? "Something went wrong." : e.message };
    }
    return { status: 500, code: "internal", message: "Something went wrong." };
  }
}
