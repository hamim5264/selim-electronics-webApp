import { Body, Controller, Get, Headers, HttpCode, Inject, Module, Param, Post, Query, Res } from "@nestjs/common";
import { DATABASE_KEY_HEADER, DeleteRowsInput, ExportRowsInput, RowInput, RowsInput, SaveRowInput, TableName, UnlockInput } from "@devengine/contracts/database";
import type { Response } from "express";
import { z } from "zod";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { PlatformAuthModule } from "../platform-auth/platform-auth.module.js";
import { DatabaseService } from "./database.service.js";

const Name = new ZodPipe(TableName), Key = () => Headers(DATABASE_KEY_HEADER);

/** Super Admin → Database. What is looked for goes in the body, because addresses end up in logs. */
@PlatformOnly()
@Controller("platform/database")
export class DatabaseController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  overview() {
    return this.db.overview();
  }

  @Post("unlock")
  @HttpCode(200)
  unlock(@Body(new ZodPipe(UnlockInput)) body: UnlockInput) {
    return this.db.unlock(body);
  }

  @Post("export")
  @HttpCode(200)
  async exportAll(@Key() key: string | undefined, @Res() res: Response) {
    send(res, await this.db.exportAll(key), "application/zip", "database.zip");
  }

  @Get("tables/:name")
  table(@Param("name", Name) name: string) {
    return this.db.table(name);
  }

  @Get("tables/:name/words/:column")
  words(@Key() key: string | undefined, @Param("name", Name) name: string, @Param("column", Name) column: string, @Query("shop", new ZodPipe(z.uuid().optional())) shop?: string) {
    return this.db.words(key, name, column, shop ?? null);
  }

  @Post("tables/:name/rows")
  @HttpCode(200)
  rows(@Key() key: string | undefined, @Param("name", Name) name: string, @Body(new ZodPipe(RowsInput)) body: z.output<typeof RowsInput>) {
    return this.db.rows(key, name, body);
  }

  @Post("tables/:name/row")
  @HttpCode(200)
  row(@Key() key: string | undefined, @Param("name", Name) name: string, @Body(new ZodPipe(RowInput)) body: z.output<typeof RowInput>) {
    return this.db.row(key, name, body);
  }

  @Post("tables/:name/save")
  @HttpCode(200)
  save(@Key() key: string | undefined, @Param("name", Name) name: string, @Body(new ZodPipe(SaveRowInput)) body: z.output<typeof SaveRowInput>) {
    return this.db.save(key, name, body);
  }

  @Post("tables/:name/delete")
  @HttpCode(200)
  delete(@Key() key: string | undefined, @Param("name", Name) name: string, @Body(new ZodPipe(DeleteRowsInput)) body: z.output<typeof DeleteRowsInput>) {
    return this.db.delete(key, name, body);
  }

  @Post("tables/:name/export")
  @HttpCode(200)
  async export(@Key() key: string | undefined, @Param("name", Name) name: string, @Body(new ZodPipe(ExportRowsInput)) body: z.output<typeof ExportRowsInput>, @Res() res: Response) {
    const f = await this.db.export(key, name, body);
    send(res, f.file, f.type, f.name);
  }
}

function send(res: Response, file: Buffer, type: string, name: string): void {
  res.setHeader("content-type", type);
  res.setHeader("content-disposition", `attachment; filename="${name}"`);
  res.setHeader("cache-control", "private, no-store");
  res.end(file);
}

@Module({ imports: [PlatformAuthModule], controllers: [DatabaseController], providers: [DatabaseService] })
export class DatabaseModule {}
