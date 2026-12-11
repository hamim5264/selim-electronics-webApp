# @devengine/core

Business rules shared by the web app, the backend and (from H6) the storefront. Pure TypeScript only: no React, no browser or Node APIs, no I/O, no imports from `src/`.

- Import a module by path: `import { resolveEntitlements } from "@devengine/core/entitlements/resolver"`.
- Relative imports inside this package use the `.ts` extension (`./catalogue.ts`), because Node runs these files directly with type stripping. Only erasable TypeScript syntax is allowed: no `enum`, `namespace` or constructor parameter properties.
- Tests sit next to the code (`*.test.ts`) and run with the web tests (`npm test` at the root).
- When a rule moves here from `src/`, the old file becomes a one-line re-export so no web import changes. See `backend/PLAN.md` §4.

| Module | Moved | Used by |
|---|---|---|
| `entitlements/catalogue`, `entitlements/resolver` | H0 | web, backend (H1 guards and `/context`) |
| `posMath` | H0 | web POS, backend (H3 sales) |

Planned (moved and split in the step that first needs them): promotions (H3/H4), ledger and money maths (H4), order pricing, delivery charges, risk, smart paste (H5), HR maths (H7), VAT (H9), proration (H8), receipt encoders (Flutter phase).
