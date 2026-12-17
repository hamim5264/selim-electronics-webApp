import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Req, Res } from "@nestjs/common";
import { FileCreateInput } from "@devengine/contracts/files";
import type { Request, Response } from "express";
import { Public } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { LocalStorage } from "../../storage/storage.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { FilesService } from "./files.service.js";

@Controller("t/:slug/files")
export class FilesController {
  constructor(@Inject(FilesService) private readonly svc: FilesService) {}

  @TenantRoute({ write: true })
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(FileCreateInput)) body: FileCreateInput) {
    return this.svc.create(whoIs(req), body);
  }

  @TenantRoute({ write: true })
  @Post(":id/complete")
  @HttpCode(200)
  complete(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.complete(whoIs(req), id);
  }

  /** Its addresses are public anyway; whoever may upload must be able to see when it's done. */
  @TenantRoute()
  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(id);
  }
}

/** `people` and `platform` are folders like a shop's: photos of people, and the platform's own logos. */
const IMAGE_KEY = /^([0-9a-f-]{36}|people|platform)\/img\/[0-9a-f-]{36}-((sm|md|lg)\.webp|(logo|icon)\.png)$/;

/** What R2 and the CDN do once deployed: take signed uploads and serve processed images. */
@Controller()
export class LocalMediaController {
  constructor(@Inject(LocalStorage) private readonly storage: LocalStorage) {}

  /** The signed address is the permission: it names one file, its type and its size. */
  @Public()
  @Put("uploads/:token")
  @HttpCode(204)
  async upload(@Param("token") token: string, @Req() req: Request): Promise<void> {
    const claim = await this.storage.readUpload(token);
    if (!claim) throw new AppError("forbidden", "This upload link is too old. Pick the photo again.", { reason: "upload_expired" });
    const bytes = req.body as unknown;
    if (!Buffer.isBuffer(bytes) || req.headers["content-type"] !== claim.mime || bytes.length !== claim.size) {
      throw new AppError("validation_failed", "The file doesn't match what was asked for.");
    }
    await this.storage.put(claim.key, bytes);
  }

  /** Only processed images are public; originals never are. */
  @Public()
  @Get("media/:tenant/img/:file")
  async media(@Param("tenant") tenant: string, @Param("file") file: string, @Res() res: Response): Promise<void> {
    const key = `${tenant}/img/${file}`;
    const bytes = IMAGE_KEY.test(key) ? await this.storage.get(key) : null;
    if (!bytes) throw new AppError("not_found", "Image not found.");
    res.set({ "content-type": file.endsWith(".png") ? "image/png" : "image/webp", "cache-control": "public, max-age=31536000, immutable", "cross-origin-resource-policy": "cross-origin" }).send(bytes);
  }
}
