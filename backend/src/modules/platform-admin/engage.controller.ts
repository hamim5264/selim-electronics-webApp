import { Body, Controller, Delete, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Put } from "@nestjs/common";
import { AnnouncementInput, FlagInput, FlagKey, TicketReplyInput, TicketUpdateInput } from "@devengine/contracts/engage";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { EngageService } from "./engage.service.js";

/** Super Admin: feature flags, announcements and support tickets. */
@PlatformOnly()
@Controller("platform")
export class EngageController {
  constructor(@Inject(EngageService) private readonly svc: EngageService) {}

  @Put("flags/:key")
  saveFlag(@Param("key", new ZodPipe(FlagKey)) key: string, @Body(new ZodPipe(FlagInput)) body: FlagInput) {
    return this.svc.saveFlag(key, body);
  }

  @Post("announcements")
  createAnnouncement(@Body(new ZodPipe(AnnouncementInput)) body: AnnouncementInput) {
    return this.svc.saveAnnouncement(null, body);
  }

  @Put("announcements/:id")
  saveAnnouncement(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(AnnouncementInput)) body: AnnouncementInput) {
    return this.svc.saveAnnouncement(id, body);
  }

  @Delete("announcements/:id")
  @HttpCode(204)
  removeAnnouncement(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removeAnnouncement(id);
  }

  @Post("tickets/:id/messages")
  reply(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TicketReplyInput)) body: TicketReplyInput) {
    return this.svc.reply(id, body);
  }

  @Patch("tickets/:id")
  updateTicket(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TicketUpdateInput)) body: TicketUpdateInput) {
    return this.svc.updateTicket(id, body);
  }
}
