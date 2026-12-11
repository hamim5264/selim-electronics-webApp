import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from "@nestjs/common/constants.js";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum.js";
import type { DiscoveryService, MetadataScanner } from "@nestjs/core";
import { z } from "zod";
import { ERROR_CODES } from "@devengine/contracts/errors";
import { IS_PLATFORM, IS_PUBLIC } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";

type Json = Record<string, unknown>;
const METHODS: Partial<Record<RequestMethod, string>> = {
  [RequestMethod.GET]: "get", [RequestMethod.POST]: "post", [RequestMethod.PUT]: "put", [RequestMethod.PATCH]: "patch", [RequestMethod.DELETE]: "delete",
};
const join = (...parts: string[]) => `/${parts.map((p) => p.replace(/^\/+|\/+$/g, "")).filter(Boolean).join("/")}`;
const toOpenApiPath = (p: string) => p.replace(/:([A-Za-z_]+)/g, "{$1}");

/**
 * Builds the OpenAPI 3.1 document from the routes themselves: paths and methods from Nest's
 * metadata, request bodies from the Zod schema each route validates with (ZodPipe), security
 * from @Public()/@PlatformOnly(). Nothing to keep in sync by hand.
 */
export function buildOpenApi(discovery: DiscoveryService, scanner: MetadataScanner, version: string): Json {
  const paths: Record<string, Json> = {};
  for (const wrapper of discovery.getControllers()) {
    const instance = wrapper.instance as object | undefined;
    const cls = wrapper.metatype as (new (...a: never[]) => object) | undefined;
    if (!instance || !cls) continue;
    const base = String(Reflect.getMetadata(PATH_METADATA, cls) ?? "");
    const proto = Object.getPrototypeOf(instance) as Record<string, unknown>;
    for (const name of scanner.getAllMethodNames(proto)) {
      const handler = proto[name] as object;
      const method = METHODS[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
      const sub = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      if (!method || sub === undefined) continue;

      const path = toOpenApiPath(join("api/v1", base, sub));
      const isPublic = Reflect.getMetadata(IS_PUBLIC, handler) ?? Reflect.getMetadata(IS_PUBLIC, cls);
      const isPlatform = Reflect.getMetadata(IS_PLATFORM, handler) ?? Reflect.getMetadata(IS_PLATFORM, cls);
      const op: Json = {
        operationId: `${cls.name.replace(/Controller$/, "")}.${name}`,
        tags: [cls.name.replace(/Controller$/, "")],
        parameters: [...path.matchAll(/\{([^}]+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } })),
        responses: { default: { description: "Success, or `{ error: { code, message, details?, requestId } }`" } },
      };
      if (!isPublic) op.security = [{ [isPlatform ? "platformBearer" : "shopBearer"]: [] }];

      const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, cls, name) ?? {}) as Record<string, { index: number; pipes?: unknown[] }>;
      for (const [key, arg] of Object.entries(args)) {
        if (Number(key.split(":")[0]) !== RouteParamtypes.BODY) continue;
        const pipe = arg.pipes?.find((p): p is ZodPipe<z.ZodType> => p instanceof ZodPipe);
        const schema = pipe ? (pipe as unknown as { schema: z.ZodType }).schema : undefined;
        op.requestBody = {
          required: true,
          content: { "application/json": { schema: schema ? z.toJSONSchema(schema, { unrepresentable: "any", io: "input" }) : {} } },
        };
      }
      paths[path] = { ...paths[path], [method]: op };
    }
  }
  return {
    openapi: "3.1.0",
    info: { title: "DevEngine POS API", version, description: `Error codes: ${ERROR_CODES.join(", ")}. Money and stock POSTs need an Idempotency-Key header.` },
    servers: [{ url: "/" }],
    components: {
      securitySchemes: {
        shopBearer: { type: "http", scheme: "bearer", description: "Shop access token (or a support-session token)" },
        platformBearer: { type: "http", scheme: "bearer", description: "Super Admin access token" },
      },
    },
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
  };
}
