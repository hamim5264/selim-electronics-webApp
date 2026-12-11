import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApplicationInput, ApplicationListQuery, ApproveInput, ChecklistInput, DecisionInput, Slug } from "@devengine/contracts/applications";
import type { z } from "zod";
import { PlatformOnly, Public } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { ApplicationsService } from "./applications.service.js";

@Controller()
export class ApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly apps: ApplicationsService) {}

  @Post("applications")
  submit(@Body(new ZodPipe(ApplicationInput)) body: ApplicationInput) {
    return this.apps.submit(body);
  }

  @Public()
  @Get("applications/slug-available")
  async slugAvailable(@Query("slug", new ZodPipe(Slug)) slug: string) {
    return { slug, available: await this.apps.slugAvailable(slug) };
  }
}

@PlatformOnly()
@Controller("platform/applications")
export class PlatformApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly apps: ApplicationsService) {}

  @Get()
  list(@Query(new ZodPipe(ApplicationListQuery)) q: z.infer<typeof ApplicationListQuery>) {
    return this.apps.list(q.status);
  }

  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.apps.get(id);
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
