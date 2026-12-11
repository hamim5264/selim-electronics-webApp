# infra

Everything needed to run the platform's servers.

| Path | What | Since |
|---|---|---|
| `compose.dev.yaml` | Postgres 18 + Redis 8 for local backend work (`npm run db:up` / `db:down`) | H0 |
| `postgres/init/` | Creates the `devengine` database and the `devengine_owner` / `devengine_app` roles on a fresh data directory. Used by local Docker, by the backend tests (Testcontainers) and later by staging and production | H0 |
| `compose.yaml`, `compose.staging.yaml`, `caddy/`, `backup/`, `scripts/` | The deployed stack: Caddy, api, worker, Postgres, Redis; backups; deploy scripts | deployment step (after H9) |

Postgres and Redis are never published to the internet: locally they bind to `127.0.0.1`; on servers they live on an internal Docker network and only Caddy publishes ports.
