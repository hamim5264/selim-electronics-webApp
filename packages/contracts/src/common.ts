import { z } from "zod";

/** UUID (v7 for ids we generate; any version accepted on input). */
export const Id = z.uuid();

/** Money in paisa (1 taka = 100 paisa). Whole numbers only; never floats. */
export const Paisa = z.number().int().safe();

/** Quantity with up to 3 decimals (weighed goods), stored as numeric(14,3). */
export const Quantity = z
  .number()
  .finite()
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, "at most 3 decimals");

/** A business date in Asia/Dhaka, YYYY-MM-DD. */
export const DhakaDate = z.iso.date();

/** Cursor pagination query (`?cursor=&limit=`). */
export const CursorQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type CursorQuery = z.infer<typeof CursorQuery>;

/** Cursor pagination response wrapper. */
export const cursorPage = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });
