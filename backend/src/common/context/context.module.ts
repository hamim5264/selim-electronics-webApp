import { Module } from "@nestjs/common";
import type { Request, Response } from "express";
import { ClsModule } from "nestjs-cls";
import { isUuid, newId } from "../ids.js";
import type { RequestContext } from "./request-context.js";

/** A client may send its own x-request-id (a UUID) to correlate logs; otherwise we make one. */
const requestIdFrom = (req: Request) => {
  const header = req.headers["x-request-id"];
  return isUuid(header) ? header : newId();
};

@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: Request) => requestIdFrom(req),
        setup: (cls, _req: Request, res: Response) => {
          (cls as unknown as { set: <K extends keyof RequestContext>(k: K, v: RequestContext[K]) => void }).set("requestId", cls.getId());
          res.setHeader("x-request-id", cls.getId());
        },
      },
    }),
  ],
})
export class ContextModule {}
