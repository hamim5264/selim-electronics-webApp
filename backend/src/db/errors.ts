/** True when a unique index refused the row: someone else took that code or name first. */
export const isUniqueClash = (e: unknown): boolean => (e as { code?: string } | null)?.code === "P2002";
