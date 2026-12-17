import { Inject, Injectable } from "@nestjs/common";
import type { AreaList, AreaQuery, CourierConnectInput, CourierView, HookView, StoreList } from "@devengine/contracts/delivery";
import type { CourierDefinition } from "@devengine/core/couriers/definition";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { newOpaqueToken } from "../../common/crypto/tokens.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { CourierRunner, type Outcome, type Session } from "./runner.js";
import { TenantVault } from "./vault.js";

type Account = NonNullable<Awaited<ReturnType<Tx["courierAccount"]["findFirst"]>>>;
export type Stored = { fields: Record<string, string>; hookSecret: string };
export const secretName = (courier: string) => `courier:${courier}`;
export const defOf = (c: { definition: unknown }) => c.definition as CourierDefinition;
/** A field with this key means the courier makes the webhook secret itself, and the shop types it in here. */
const OWN_HOOK_SECRET = "webhook_secret";

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9ঀ-৿]+/g, "");
/** The courier's area with this name, when there is exactly one that fits. */
export function sameName(items: { id: string; name: string }[], name: string | undefined): string | null {
  const want = plain(name ?? "");
  if (!want) return null;
  const exact = items.filter((i) => plain(i.name) === want);
  if (exact.length === 1) return exact[0].id;
  const close = exact.length ? [] : items.filter((i) => plain(i.name.replace(/\(.*?\)/g, "")) === want);
  return close.length === 1 ? close[0].id : null;
}

/** The couriers a shop can use, and its own keys for them. Keys only go in: nothing here gives one back. */
@Injectable()
export class CouriersService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(TenantVault) private readonly vault: TenantVault, @Inject(CourierRunner) private readonly runner: CourierRunner, @Inject(ENV) private readonly env: Env,
  ) {}

  list(who: Who): Promise<CourierView[]> {
    return this.db.run((tx) => this.views(tx, who));
  }

  async views(tx: Tx, who: Who): Promise<CourierView[]> {
    const accounts = new Map((await tx.courierAccount.findMany()).map((a) => [a.courier, a]));
    // One that was switched off stays visible where it is connected, so it can be disconnected.
    const rows = await tx.courier.findMany({ where: { OR: [{ active: true }, { key: { in: [...accounts.keys()] } }] }, orderBy: { name: "asc" } });
    return rows.map((r) => view(who, defOf(r), accounts.get(r.key))).sort((a, b) => Number(a.api === false) - Number(b.api === false));
  }

  /** Pickup stores as the courier lists them; asking for them also proves the keys. */
  async stores(who: Who, key: string, i: CourierConnectInput): Promise<StoreList> {
    const { s } = await this.db.run((tx) => this.draft(tx, who, key, i));
    missing(s.def, s.fields, true);
    const r = await this.runner.stores(s, true);
    return { items: must(r) };
  }

  async connect(who: Who, key: string, i: CourierConnectInput): Promise<CourierView[]> {
    const { s, stored } = await this.db.run((tx) => this.draft(tx, who, key, i));
    missing(s.def, s.fields, false);
    if (s.def.api) must(await this.runner.test(s));
    return this.db.run(async (tx) => {
      const values = Object.fromEntries(s.def.fields.flatMap((f) => (s.fields[f.key] ? [[f.key, f.secret ? masked(s.fields[f.key]) : s.fields[f.key]]] : [])));
      const had = await tx.courierAccount.findFirst({ where: { courier: key } });
      const first = !(await tx.courierAccount.count({ where: { isDefault: true } }));
      const data = { sandbox: s.sandbox, values, storeName: i.storeName ?? had?.storeName ?? null, status: "connected", problem: null };
      if (had) await tx.courierAccount.update({ where: { id: had.id }, data });
      else await tx.courierAccount.create({ data: { id: newId(), tenantId: who.tenantId, courier: key, ...data, isDefault: first, hookToken: newOpaqueToken() } });
      if (s.def.api) await this.vault.put(tx, who.tenantId, secretName(key), { fields: s.fields, hookSecret: stored?.hookSecret ?? newOpaqueToken() } satisfies Stored);
      await auditAs(tx, who, had ? "courier.update" : "courier.connect", `courier:${key}`, { sandbox: s.sandbox });
      return this.views(tx, who);
    });
  }

  disconnect(who: Who, key: string): Promise<CourierView[]> {
    return this.db.run(async (tx) => {
      const a = await tx.courierAccount.findFirst({ where: { courier: key } });
      if (!a) throw new AppError("not_found", "This courier isn't connected.");
      await tx.courierAccount.delete({ where: { id: a.id } });
      await this.vault.remove(tx, who.tenantId, secretName(key));
      const next = a.isDefault ? await tx.courierAccount.findFirst({ orderBy: { connectedAt: "asc" } }) : null;
      if (next) await tx.courierAccount.update({ where: { id: next.id }, data: { isDefault: true } });
      await auditAs(tx, who, "courier.disconnect", `courier:${key}`);
      return this.views(tx, who);
    });
  }

  makeDefault(who: Who, key: string): Promise<CourierView[]> {
    return this.db.run(async (tx) => {
      const a = await tx.courierAccount.findFirst({ where: { courier: key } });
      if (!a) throw new AppError("validation_failed", "Connect that courier first.");
      await tx.courierAccount.updateMany({ where: { isDefault: true, id: { not: a.id } }, data: { isDefault: false } });
      await tx.courierAccount.update({ where: { id: a.id }, data: { isDefault: true } });
      await auditAs(tx, who, "courier.default", `courier:${key}`);
      return this.views(tx, who);
    });
  }

  /** What the shop types into the courier's panel, so the courier reports by itself. */
  hook(who: Who, key: string): Promise<HookView> {
    return this.db.run(async (tx) => {
      const { def } = await this.definition(tx, key);
      const a = await tx.courierAccount.findFirst({ where: { courier: key } });
      const stored = a && (await this.vault.get<Stored>(tx, who.tenantId, secretName(key)));
      if (!a || !stored || !def.webhook) throw new AppError("not_found", "This courier doesn't report by itself.");
      const own = def.fields.some((f) => f.key === OWN_HOOK_SECRET);
      return {
        url: `${this.env.API_ORIGIN.replace(/\/+$/, "")}/api/v1/hooks/${key}/${a.hookToken}`, secret: def.webhook.auth.kind === "url" || own ? null : stored.hookSecret,
        header: def.webhook.auth.kind === "bearer" ? "Authorization" : (def.webhook.auth.header ?? null), lastAt: a.lastHookAt?.toISOString() ?? null,
      };
    });
  }

  /** One level of the courier's own areas, and which one fits the customer's address. */
  async areas(who: Who, key: string, q: AreaQuery): Promise<AreaList> {
    const { level, district, upazila, ...chosen } = q as Record<string, string>;
    const { s, choice } = await this.db.run(async (tx) => {
      const s = await this.session(tx, who.tenantId, key);
      const row = await tx.courierAreaChoice.findFirst({ where: { courier: key, sandbox: s.sandbox, district: district ?? "", upazila: upazila ?? "" } });
      return { s, choice: row?.area as Record<string, { id: string }> | undefined };
    });
    const at = s.def.areas?.find((a) => a.key === level);
    if (!at) throw new AppError("not_found", "This courier has no such area.");
    const items = must(await this.runner.areas(s, level, chosen));
    const last = choice?.[level]?.id;
    return { items, pick: last && items.some((i) => i.id === last) ? last : at.match ? sameName(items, at.match === "district" ? district : upazila) : null };
  }

  // ── for booking, tracking and webhooks ────────────────────────────────────────────────
  async definition(tx: Tx, key: string): Promise<{ def: CourierDefinition; active: boolean }> {
    const row = await tx.courier.findFirst({ where: { key } });
    if (!row) throw new AppError("not_found", "Courier not found.");
    return { def: defOf(row), active: row.active };
  }

  /** The courier with this shop's keys. */
  async session(tx: Tx, tenantId: string, key: string): Promise<Session & { account: Account; hookSecret: string }> {
    const { def } = await this.definition(tx, key);
    const account = await tx.courierAccount.findFirst({ where: { courier: key } });
    const stored = account && (await this.vault.get<Stored>(tx, tenantId, secretName(key)));
    if (!account || !stored) throw new AppError("validation_failed", `Connect ${def.name} first.`, { reason: "courier_not_connected" });
    return { tenantId, def, sandbox: account.sandbox, fields: stored.fields, account, hookSecret: def.fields.some((f) => f.key === OWN_HOOK_SECRET) ? (stored.fields[OWN_HOOK_SECRET] ?? "") : stored.hookSecret };
  }

  /** The courier stopped taking the keys (or takes them again): shown on the couriers page. */
  async health(tx: Tx, key: string, problem: string | null): Promise<void> {
    await tx.courierAccount.updateMany({ where: { courier: key, status: problem ? "connected" : "error" }, data: { status: problem ? "error" : "connected", problem: problem?.slice(0, 300) ?? null } });
  }

  private async draft(tx: Tx, who: Who, key: string, i: CourierConnectInput): Promise<{ s: Session; stored: Stored | null }> {
    const { def, active } = await this.definition(tx, key);
    const stored = await this.vault.get<Stored>(tx, who.tenantId, secretName(key));
    if (!active && !stored) throw new AppError("validation_failed", `${def.name} can't be connected at the moment.`);
    if (i.sandbox && !def.baseUrl?.sandbox) throw new AppError("validation_failed", `${def.name} has no test server.`, [{ path: "sandbox", message: "none" }]);
    const fields = Object.fromEntries(def.fields.flatMap((f) => {
      const v = i.fields[f.key] || (f.secret || i.fields[f.key] === undefined ? stored?.fields[f.key] : undefined);
      return v ? [[f.key, v]] : [];
    }));
    return { s: { tenantId: who.tenantId, def, sandbox: i.sandbox, fields }, stored };
  }
}

function missing(def: CourierDefinition, fields: Record<string, string>, beforeStore: boolean): void {
  const gap = def.fields.find((f) => !f.optional && !fields[f.key] && !(beforeStore && f.store));
  if (gap) throw new AppError("validation_failed", `Enter the ${gap.label}.`, [{ path: `fields.${gap.key}`, message: "required" }]);
}
function must<T>(r: Outcome<T>): T {
  if (r.ok) return r.value;
  throw new AppError(r.auth || r.status ? "validation_failed" : "unavailable", r.message, { reason: r.auth ? "courier_keys" : "courier" });
}
const masked = (v: string) => (v.length >= 12 ? `••••${v.slice(-4)}` : "••••");

function view(who: Who, d: CourierDefinition, a: Account | undefined): CourierView {
  const sees = who.can("settings.manage");
  return {
    key: d.key, name: d.name, nameBn: d.nameBn || d.name, help: d.help, helpBn: d.helpBn, website: d.website, api: d.api, hasSandbox: !!d.baseUrl?.sandbox, hasStores: !!d.stores, canCancel: !!d.cancel, hasWebhook: !!d.webhook,
    fields: d.fields.map((f) => ({ key: f.key, label: f.label, labelBn: f.labelBn, secret: !!f.secret, optional: !!f.optional, help: f.help, store: !!f.store })),
    areas: (d.areas ?? []).map((x) => ({ key: x.key, label: x.label, labelBn: x.labelBn, optional: !!x.optional })),
    account: a ? {
      sandbox: a.sandbox, isDefault: a.isDefault, status: a.status as "connected" | "error", problem: a.problem ?? undefined, connectedAt: a.connectedAt.toISOString(), storeName: a.storeName ?? undefined,
      values: sees ? (a.values as Record<string, string>) : {}, lastHookAt: a.lastHookAt?.toISOString() ?? null,
    } : null,
  };
}
export const areaJson = (v: Record<string, { id: string; name: string }>) => v as JsonInput;
