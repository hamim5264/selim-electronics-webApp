import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Res } from "@nestjs/common";
import { AuditQuery, DeletionInput, NoteInput, NotePatch, ReasonInput, TestMessageInput } from "@devengine/contracts/shop-care";
import type { Response } from "express";
import type { z } from "zod";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { AuditLogService } from "./audit-log.service.js";
import { ShopCareService } from "./shop-care.service.js";
import { SystemService } from "./system.service.js";

/** Super Admin: one shop's people, notes and data; the whole audit log; the state of the server. */
@PlatformOnly()
@Controller("platform")
export class ShopCareController {
  constructor(@Inject(ShopCareService) private readonly care: ShopCareService, @Inject(AuditLogService) private readonly log: AuditLogService, @Inject(SystemService) private readonly system: SystemService) {}

  @Get("tenants/:id/care")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.care.care(id);
  }

  @Post("tenants/:id/notes")
  addNote(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(NoteInput)) body: z.infer<typeof NoteInput>) {
    return this.care.addNote(id, body.body);
  }

  @Patch("tenants/:id/notes/:noteId")
  @HttpCode(204)
  pinNote(@Param("id", ParseUUIDPipe) id: string, @Param("noteId", ParseUUIDPipe) noteId: string, @Body(new ZodPipe(NotePatch)) body: z.infer<typeof NotePatch>) {
    return this.care.pinNote(id, noteId, body.pinned);
  }

  @Delete("tenants/:id/notes/:noteId")
  @HttpCode(204)
  removeNote(@Param("id", ParseUUIDPipe) id: string, @Param("noteId", ParseUUIDPipe) noteId: string) {
    return this.care.removeNote(id, noteId);
  }

  @Post("tenants/:id/people/:memberId/reset")
  @HttpCode(204)
  reset(@Param("id", ParseUUIDPipe) id: string, @Param("memberId", ParseUUIDPipe) memberId: string, @Body(new ZodPipe(ReasonInput)) body: z.infer<typeof ReasonInput>) {
    return this.care.resetSignin(id, memberId, body.reason);
  }

  @Post("tenants/:id/exports")
  startExport(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReasonInput)) body: z.infer<typeof ReasonInput>) {
    return this.care.startExport(id, body.reason);
  }

  @Get("tenants/:id/exports/:exportId/file")
  async exportFile(@Param("id", ParseUUIDPipe) id: string, @Param("exportId", ParseUUIDPipe) exportId: string, @Res() res: Response): Promise<void> {
    const f = await this.care.exportFile(id, exportId);
    res.set({ "content-type": "application/zip", "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "private, no-store" }).send(f.bytes);
  }

  @Post("tenants/:id/deletion")
  planDeletion(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(DeletionInput)) body: DeletionInput) {
    return this.care.planDeletion(id, body);
  }

  @Delete("tenants/:id/deletion")
  @HttpCode(204)
  cancelDeletion(@Param("id", ParseUUIDPipe) id: string) {
    return this.care.cancelDeletion(id);
  }

  @Get("audit")
  audit(@Query(new ZodPipe(AuditQuery)) q: AuditQuery) {
    return this.log.page(q);
  }

  @Get("system")
  status() {
    return this.system.view();
  }

  @Post("system/test")
  @HttpCode(200)
  test(@Body(new ZodPipe(TestMessageInput)) body: TestMessageInput) {
    return this.system.test(body);
  }
}
