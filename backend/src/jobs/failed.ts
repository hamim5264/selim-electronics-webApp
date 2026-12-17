import type { Logger } from "@nestjs/common";
import { noteProblem } from "../common/errors/problems.js";

/** A job failed: to the log each time, to the list of problems once it won't be tried again. */
export function jobFailed(log: Logger, job: { name: string; attemptsMade: number; opts: { attempts?: number } } | undefined, err: Error, tenantId?: string): void {
  log.error({ err, job: job?.name, tenantId }, "job failed");
  if (!job || job.attemptsMade >= (job.opts.attempts ?? 1)) noteProblem({ source: "job", place: job?.name ?? "a background job", err, tenantId });
}
