import { Module } from "@nestjs/common";
import { FilesController, LocalMediaController } from "./files.controller.js";
import { FilesService } from "./files.service.js";

@Module({ controllers: [FilesController, LocalMediaController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
