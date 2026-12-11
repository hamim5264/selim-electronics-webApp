import { ERROR_STATUS, type ErrorCode } from "@devengine/contracts/errors";

/**
 * The only error type business code throws. `code` comes from @devengine/contracts,
 * so every client can translate it (Bangla and English).
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    readonly status: number = ERROR_STATUS[code],
  ) {
    super(message);
    this.name = "AppError";
  }
}
