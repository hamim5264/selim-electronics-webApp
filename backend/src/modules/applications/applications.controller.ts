import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Res } from "@nestjs/common";
import { ApplicationInput, ApplicationListQuery, ApplicationReply, ApproveInput, ChecklistInput, DecisionInput, DocInput, Slug } from "@devengine/contracts/applications";
import type { Response } from "express";
import type { z } from "zod";
import { PlatformOnly, Public } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { ApplicationsService } from "./applications.service.js";
import { PapersService } from "./papers.service.js";

@Controller()
export class ApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly apps: ApplicationsService, @Inject(PapersService) private readonly papers: PapersService) {}

  @Post("applications")
  submit(@Body(new ZodPipe(ApplicationInput)) body: ApplicationInput) {
    return this.apps.submit(body);
  }

  @Public()
  @Get("applications/slug-available")
  async slugAvailable(@Query("slug", new ZodPipe(Slug)) slug: string) {
    return { slug, available: await this.apps.slugAvailable(slug) };
  }

  @Public()
  @Get("applications/rules")
  rules() {
    return this.apps.rules();
  }

  @Post("applications/:id/reply")
  @HttpCode(200)
  reply(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ApplicationReply)) body: ApplicationReply) {
    return this.apps.reply(id, body);
  }

  @Post("applications/:id/files")
  addPaper(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(DocInput)) body: DocInput) {
    return this.papers.create(id, body);
  }

  @Post("applications/:id/files/:fileId/complete")
  @HttpCode(200)
  completePaper(@Param("id", ParseUUIDPipe) id: string, @Param("fileId", ParseUUIDPipe) fileId: string) {
    return this.papers.complete(id, fileId);
  }

  @Delete("applications/:id/files/:fileId")
  removePaper(@Param("id", ParseUUIDPipe) id: string, @Param("fileId", ParseUUIDPipe) fileId: string) {
    return this.papers.remove(id, fileId);
  }
}

@PlatformOnly()
@Controller("platform/applications")
export class PlatformApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly apps: ApplicationsService, @Inject(PapersService) private readonly papers: PapersService) {}

  @Get()
  list(@Query(new ZodPipe(ApplicationListQuery)) q: z.infer<typeof ApplicationListQuery>) {
    return this.apps.list(q.status);
  }

  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.apps.get(id);
  }

  /** A paper of the applicant. Opening it is written down. */
  @Get(":id/files/:fileId")
  async paper(@Param("id", ParseUUIDPipe) id: string, @Param("fileId", ParseUUIDPipe) fileId: string, @Res() res: Response): Promise<void> {
    const f = await this.papers.open(id, fileId);
    res.set({ "content-type": f.mime, "content-disposition": `inline; filename="${f.name}"`, "cache-control": "private, no-store" }).send(f.bytes);
  }

  @Patch(":id/checklist")
  checklist(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ChecklistInput)) body: z.infer<typeof ChecklistInput>) {
    return this.apps.setChecklist(id, body.checklist);
  }

  @Post(":id/approve")
  approve(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ApproveInput)) body: ApproveInput) {
    return this.apps.approve(id, body);
  }

  @Post(":id/request-docs")
  requestDocs(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(DecisionInput)) body: DecisionInput) {
    return this.apps.requestDocs(id, body.message);
  }

  @Post(":id/reject")
  reject(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(DecisionInput)) body: DecisionInput) {
    return this.apps.reject(id, body.message);
  }
}
