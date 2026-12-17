import { Inject, Injectable } from "@nestjs/common";
import {
  SETTINGS_INPUT, SETTINGS_SECTIONS, defaultSettings, type ReceiptSettingsInput, type SettingsSection, type ShopSettingsValues, type ShopSettingsView, type TaxSettingsInput,
} from "@devengine/contracts/shop-settings";
import { checkHrSettings, sortHolidays } from "@devengine/core/hr";
import { AppError } from "../../common/errors/app-error.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { dataPicture, isPicture } from "../files/pictures.js";

/** Receipt templates a shop keeps: an old receipt prints as it did when it was issued. */
const KEEP_VERSIONS = 30;

/** Every section: what the shop saved, or the defaults. Runs in the caller's tenant transaction. */
export async function readSettings(tx: Tx, tenantId: string): Promise<ShopSettingsView> {
  const t = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const rows = new Map((await tx.tenantSetting.findMany()).map((r) => [r.section, r]));
  const defaults = defaultSettings({ ...t, createdAt: t.createdAt.toISOString() });
  return Object.fromEntries(SETTINGS_SECTIONS.map((s) => [s, { version: rows.get(s)?.version ?? 0, value: rows.get(s)?.value ?? defaults[s] }])) as ShopSettingsView;
}

/** A file that only calls itself a picture is refused before anything is saved. */
async function checkPictures(b: ShopSettingsValues["business"]): Promise<void> {
  for (const path of ["logo", "favicon"] as const) {
    const p = dataPicture(b[path]);
    if (p && !(await isPicture(p.bytes))) throw new AppError("validation_failed", "This picture can't be read. Use a JPG, PNG or WebP.", [{ path, message: "unreadable" }]);
  }
}

/** Settings the till, receipts and the tax invoice use. Each section has a version, so two people can't overwrite each other. */
@Injectable()
export class ShopSettingsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  all(who: Who): Promise<ShopSettingsView> {
    return this.db.run((tx) => readSettings(tx, who.tenantId));
  }

  async save(who: Who, section: string, version: number, body: unknown): Promise<ShopSettingsView> {
    if (!SETTINGS_SECTIONS.includes(section as SettingsSection)) throw new AppError("not_found", "Unknown settings section.");
    const key = section as SettingsSection;
    const input = SETTINGS_INPUT[key].parse(body);
    if (key === "business") await checkPictures(input as ShopSettingsValues["business"]);
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`settings:${who.tenantId}:${key}`}, 0))::text`;
      const before = (await readSettings(tx, who.tenantId))[key];
      if (before.version !== version) throw new AppError("version_conflict", "Someone else changed these settings. Reload and try again.", { version: before.version });
      const value = this.value(who, key, input, before.value) as unknown as JsonInput;
      await tx.tenantSetting.upsert({
        where: { tenantId_section: { tenantId: who.tenantId, section: key } },
        create: { tenantId: who.tenantId, section: key, value, version: 1, updatedBy: who.userId },
        update: { value, version: { increment: 1 }, updatedBy: who.userId },
      });
      const details: Record<string, string> = {};
      if (key === "tax") {
        const from = (before.value as ShopSettingsValues["tax"]).vat.status, to = (input as TaxSettingsInput).vat.status;
        if (from !== to) Object.assign(details, { vatFrom: from, vatTo: to });
      }
      await auditAs(tx, who, "settings.update", `settings:${key}`, details);
      return readSettings(tx, who.tenantId);
    });
  }

  /** What is stored: the form plus what only the server adds (VAT history, receipt template versions). */
  private value(who: Who, key: SettingsSection, input: unknown, before: unknown): unknown {
    const now = new Date().toISOString();
    if (key === "tax") {
      const { effectiveFrom, ...t } = input as TaxSettingsInput;
      const old = before as ShopSettingsValues["tax"];
      if (t.vat.status === old.vat.status) return { ...t, tax: { ...t.tax, history: old.tax.history } };
      if (!effectiveFrom) throw new AppError("validation_failed", "Pick the date the new VAT status takes effect.", [{ path: "effectiveFrom", message: "required" }]);
      return { ...t, tax: { ...t.tax, history: [...old.tax.history, { status: t.vat.status, from: effectiveFrom, at: now, by: who.name }] } };
    }
    if (key === "receipts") {
      const i = input as ReceiptSettingsInput;
      const old = before as ShopSettingsValues["receipts"];
      const version = Math.max(0, ...old.receiptVersions.map((v) => v.version)) + 1;
      const receiptX = { ...i.receiptX, version };
      const receipt = { ...i.receipt, width: receiptX.paper === "a4" ? i.receipt.width : receiptX.paper };
      return { receipt, receiptX, receiptVersions: [...old.receiptVersions, { version, at: now, by: who.name, receipt, extra: receiptX }].slice(-KEEP_VERSIONS) };
    }
    if (key === "hr") {
      const { hr } = input as ShopSettingsValues["hr"], problem = checkHrSettings(hr);
      if (problem) throw new AppError("validation_failed", problem.msg);
      return { hr: sortHolidays(hr) };
    }
    return input;
  }
}
