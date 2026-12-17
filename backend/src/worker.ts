import "./config/load-env.js";
import "./instrument.js";
import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { WorkerModule } from "./worker.module.js";

process.env.IS_WORKER = "true";

// Same code base as the API, no HTTP routes: runs BullMQ processors and schedules.
const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
app.useLogger(app.get(Logger));
app.enableShutdownHooks();
await app.init();
