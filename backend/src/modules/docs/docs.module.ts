import { Controller, Get, Inject, Module } from "@nestjs/common";
import { DiscoveryModule, DiscoveryService, MetadataScanner } from "@nestjs/core";
import { Public } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { buildOpenApi } from "./openapi.js";

/** GET /api/v1/docs: the OpenAPI document. Off in production unless API_DOCS=true. */
@Controller("docs")
export class DocsController {
  private doc?: Record<string, unknown>;
  private openDoc?: Record<string, unknown>;

  constructor(
    @Inject(DiscoveryService) private readonly discovery: DiscoveryService,
    @Inject(MetadataScanner) private readonly scanner: MetadataScanner,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The open API alone, for whoever writes software with a shop's key: always there. */
  @Public()
  @Get("open")
  open() {
    this.openDoc ??= buildOpenApi(this.discovery, this.scanner, this.env.APP_VERSION, "open");
    return this.openDoc;
  }

  @Public()
  @Get()
  openapi() {
    if (!(this.env.API_DOCS ?? this.env.NODE_ENV !== "production")) throw new AppError("not_found", "Not found.");
    this.doc ??= buildOpenApi(this.discovery, this.scanner, this.env.APP_VERSION);
    return this.doc;
  }
}

@Module({ imports: [DiscoveryModule], controllers: [DocsController] })
export class DocsModule {}
