# @devengine/contracts

What the API accepts and returns, shared by the backend and every client (web app, storefront, Flutter through the generated OpenAPI).

- `errors.ts`: the error codes, their default HTTP status, and the error body `{ error: { code, message, details?, requestId } }`. Codes are never renamed once shipped.
- `common.ts`: shared pieces (ids, paisa amounts, quantities, Dhaka dates, cursor pagination).
- `features.ts`: feature and limit keys, re-exported from `@devengine/core`.
- `health.ts`: the health endpoint's response.
- One file per business area is added in the step that builds it (`auth.ts` in H1, `catalogue.ts` in H2, …).

Same rules as `@devengine/core`: TypeScript source run directly, `.ts` extensions in relative imports, erasable syntax only.
