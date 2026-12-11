import { DEFAULT_SETTINGS, PlatformSettingsSchema, type PlatformSettings, type SettingsKey } from "@devengine/contracts/settings";
import type { JsonInput, Tx } from "./tenant-db.js";

/**
 * Platform settings, one row per section. A section nobody saved yet (or one that no longer
 * parses after a schema change) falls back to its default. Readable in the platform and
 * sign-in scopes (registration checks reserved shop addresses).
 */
export async function readSettings(tx: Tx): Promise<PlatformSettings> {
  const rows = await tx.platformSetting.findMany();
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    const key = r.key as SettingsKey;
    const schema = PlatformSettingsSchema.shape[key];
    if (!schema) continue;
    const parsed = schema.safeParse(r.value);
    if (parsed.success) (out as Record<SettingsKey, unknown>)[key] = parsed.data;
  }
  return out;
}

export async function writeSetting(tx: Tx, key: SettingsKey, value: unknown, userId: string): Promise<void> {
  const json = value as JsonInput;
  await tx.platformSetting.upsert({ where: { key }, create: { key, value: json, updatedBy: userId }, update: { value: json, updatedBy: userId } });
}
