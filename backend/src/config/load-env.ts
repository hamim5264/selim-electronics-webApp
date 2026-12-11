// Imported first by the entry points (main.ts, worker.ts). Loads backend/.env in development.
// Variables already set in the environment win; servers never have a .env next to the code.
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
