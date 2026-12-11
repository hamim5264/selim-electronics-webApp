# DevEngine POS · backend only

This branch holds **only the backend** of DevEngine POS: the NestJS API and worker, the shared business rules and API contracts, and the local Docker setup. There is no web app here.

| Branch | What it holds |
|---|---|
| `main` | The UI prototype (phases A–G), deployed to GitHub Pages |
| `backend-only` (this one) | The backend alone |
| `backend-frontend` | The web app and the backend together (the web app's API mode talks to this backend) |

## What's here

```
backend/            NestJS 12 API + BullMQ worker, Prisma 7, PostgreSQL 18 (forced row-level security)
packages/core/      business rules shared with the clients (entitlements, prices, POS maths, roles)
packages/contracts/ request/response schemas (Zod) and error codes
infra/              Docker Compose for local Postgres + Redis
docs/               the product handbook and the backend design (phase H)
```

## Run it

Needs Node 26 (see `.mise.toml`) and Docker.

```bash
npm install
cp backend/.env.example backend/.env
npm run db:up            # Postgres + Redis in Docker
npm run db:migrate
npm run db:seed          # plans and add-ons
npm run admin:create -- --email you@example.com --name "Your Name"
npm run dev:api          # http://localhost:3000/api/v1/health · API docs at /api/v1/docs
npm test                 # shared-rule tests + API tests (starts its own Postgres and Redis)
```

Start with [backend/README.md](backend/README.md): it explains the reading order, the working rules ([backend/AGENTS.md](backend/AGENTS.md)), the plan ([backend/PLAN.md](backend/PLAN.md)) and where work stands ([backend/MEMORY.md](backend/MEMORY.md)).
