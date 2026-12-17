import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";

@Injectable()
export class DbHealth {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async ping(): Promise<void> {
    await this.prisma.client.$queryRaw`select 1`;
  }

  async sizeMb(): Promise<number> {
    const [{ n }] = await this.prisma.client.$queryRaw<{ n: bigint }[]>`select pg_database_size(current_database()) as n`;
    return Math.round(Number(n) / 1024 / 1024);
  }
}
