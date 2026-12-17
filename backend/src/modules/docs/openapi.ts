import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from "@nestjs/common/constants.js";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum.js";
import type { DiscoveryService, MetadataScanner } from "@nestjs/core";
import { z } from "zod";
import { ERROR_CODES } from "@devengine/contracts/errors";
import { IS_PLATFORM, IS_PUBLIC } from "../../common/auth/public.decorator.js";
import { brandName } from "../../common/brand.js";
import { OPEN_ROUTE, type OpenRouteInfo } from "../open-api/open.guard.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";

type Json = Record<string, unknown>;
const METHODS: Partial<Record<RequestMethod, string>> = {
  [RequestMethod.GET]: "get", [RequestMethod.POST]: "post", [RequestMethod.PUT]: "put", [RequestMethod.PATCH]: "patch", [RequestMethod.DELETE]: "delete",
};
const join = (...parts: string[]) => `/${parts.map((p) => p.replace(/^\/+|\/+$/g, "")).filter(Boolean).join("/")}`;
const toOpenApiPath = (p: string) => p.replace(/:([A-Za-z_]+)/g, "{$1}");

/** The query of an open route, field by field. */
function queryOf(pipes: unknown[] | undefined): Json[] {
  const pipe = pipes?.find((p): p is ZodPipe<z.ZodType> => p instanceof ZodPipe);
  if (!pipe) return [];
  const s = z.toJSONSchema((pipe as unknown as { schema: z.ZodType }).schema, { unrepresentable: "any", io: "input" }) as { properties?: Record<string, Json>; required?: string[] };
  return Object.entries(s.properties ?? {}).map(([name, schema]) => ({ name, in: "query", required: s.required?.includes(name) ?? false, schema }));
}

/**
 * Builds the OpenAPI 3.1 document from the routes themselves: paths and methods from Nest's
 * metadata, request bodies from the Zod schema each route validates with (ZodPipe), security
 * from @Public()/@PlatformOnly(). Nothing to keep in sync by hand.
 */
export function buildOpenApi(discovery: DiscoveryService, scanner: MetadataScanner, version: string, only?: "open"): Json {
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
      const open = Reflect.getMetadata(OPEN_ROUTE, handler) as OpenRouteInfo | undefined;
      if (only && !open) continue;
      const isPublic = Reflect.getMetadata(IS_PUBLIC, handler) ?? Reflect.getMetadata(IS_PUBLIC, cls);
      const isPlatform = Reflect.getMetadata(IS_PLATFORM, handler) ?? Reflect.getMetadata(IS_PLATFORM, cls);
      const op: Json = {
        operationId: `${cls.name.replace(/Controller$/, "")}.${name}`,
        tags: [cls.name.replace(/Controller$/, "")],
        parameters: [...path.matchAll(/\{([^}]+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } })),
        responses: { default: { description: "Success, or `{ error: { code, message, details?, requestId } }`" } },
      };
      if (open) {
        op.summary = open.summary;
        op.description = `The key needs "${open.scope}".`;
        op.security = [{ shopApiKey: [] }];
        op.responses = { [method === "post" ? "201" : "200"]: { description: "Success", content: { "application/json": { schema: z.toJSONSchema(open.response as z.ZodType, { unrepresentable: "any" }) } } }, default: { description: "`{ error: { code, message, details?, requestId } }`" } };
        if (open.write) (op.parameters as Json[]).push({ name: "Idempotency-Key", in: "header", required: true, description: "8 to 200 characters, new for every new record. The same key again gives the first answer again.", schema: { type: "string", minLength: 8, maxLength: 200 } });
      } else if (!isPublic) op.security = [{ [isPlatform ? "platformBearer" : "shopBearer"]: [] }];

      const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, cls, name) ?? {}) as Record<string, { index: number; pipes?: unknown[] }>;
      for (const [key, arg] of Object.entries(args)) {
        if (open && Number(key.split(":")[0]) === RouteParamtypes.QUERY) (op.parameters as Json[]).push(...queryOf(arg.pipes));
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
    info: only ? { title: `${brandName()} open API`, version: "1", description: `Products, stock, customers, orders and sales of one shop. Money is in paisa (12500 = 125.00 taka), times are UTC. Lists: send nextCursor back as cursor for the next page. Error codes: ${ERROR_CODES.join(", ")}.` } : { title: "DevEngine POS API", version, description: `Error codes: ${ERROR_CODES.join(", ")}. Money and stock POSTs need an Idempotency-Key header.` },
    servers: [{ url: "/" }],
    components: {
      securitySchemes: {
        shopApiKey: { type: "http", scheme: "bearer", description: "An API key of the shop (dek_…), made in Settings → API" },
        ...(only ? {} : {
        shopBearer: { type: "http", scheme: "bearer", description: "Shop access token (or a support-session token)" },
        platformBearer: { type: "http", scheme: "bearer", description: "Super Admin access token" },
        }),
      },
    },
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
  };
}
