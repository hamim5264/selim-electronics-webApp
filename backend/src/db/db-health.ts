import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";

@Injectable()
export class DbHealth {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async ping(): Promise<void> {
    await this.prisma.client.$queryRaw`select 1`;
  }
}
