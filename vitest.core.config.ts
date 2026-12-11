import { defineConfig } from "vitest/config";

// Unit tests of the shared business rules (packages/core). The API's own tests run with backend/vitest.config.ts.
export default defineConfig({ test: { include: ["packages/**/*.test.ts"] } });
