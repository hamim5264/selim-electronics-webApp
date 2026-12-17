import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { setBrandName } from "../common/brand.js";
import { AuthDb } from "./auth-db.js";
import { readSettings } from "./settings.js";

/** Keeps the platform's name at hand. The program that saves a new name knows it at once; the others within a minute. */
@Injectable()
export class BrandName implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(@Inject(AuthDb) private readonly db: AuthDb) {}

  onModuleInit(): void {
    void this.read();
    this.timer = setInterval(() => void this.read(), 60_000);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    clearInterval(this.timer);
  }
  /** Without the database the last known name stays. */
  private async read(): Promise<void> {
    await this.db.run(async (tx) => setBrandName((await readSettings(tx)).general.name)).catch(() => undefined);
  }
}
