import { Inject, Injectable } from "@nestjs/common";
import { DataDb } from "./data-db.js";

/** One line a day with the size of every table, for the graph in Super Admin → Database. */
@Injectable()
export class DatabaseDays {
  constructor(@Inject(DataDb) private readonly db: DataDb) {}

  /** Writes down today's size, over what was written earlier today. Hourly, and when the page is opened. */
  async take(): Promise<void> {
    const sizes = await this.db.sizes(), { bytes } = await this.db.server();
    const tables = JSON.stringify(Object.fromEntries(sizes.map((s) => [s.name, [s.bytes, s.rows]]))), rows = sizes.reduce((n, s) => n + s.rows, 0);
    await this.db.run(null, (tx) => tx.$executeRaw`insert into platform_database_days (day, bytes, rows, tables) values ((now() at time zone 'Asia/Dhaka')::date, ${bytes}::bigint, ${rows}::bigint, ${tables}::text::jsonb)
      on conflict (day) do update set bytes = excluded.bytes, rows = excluded.rows, tables = excluded.tables`);
  }
}
