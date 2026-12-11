// Sentry must start before anything else is imported (entry points import this second,
// right after load-env). With no SENTRY_DSN it stays off.
import * as Sentry from "@sentry/nestjs";

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    release: process.env.APP_VERSION,
    tracesSampleRate: 0.1,
    // Sentry 11 sends no personal data by default (backend/AGENTS.md §3.13); keep it that way.
  });
}

export const sentryEnabled = Boolean(dsn);
