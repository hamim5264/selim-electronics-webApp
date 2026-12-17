import { Inject, Injectable } from "@nestjs/common";
import type { CourierAdminView, CourierSaveInput, CourierTryInput, CourierTryResult, CourierVersionView, HookTryInput, HookTryResult } from "@devengine/contracts/couriers";
import {
  SAMPLE_ORDER, buildRequest, definitionProblems, readError, readHistory, readList, readPath, readTaka, readText, readWebhook, statusAction, trackingLink, type CourierCall, type CourierDefinition, type CourierRequest, type CourierVars,
} from "@devengine/core/couriers/definition";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { CourierHttp, NoAnswer } from "../couriers/http.js";
import { brandShort } from "../../common/brand.js";


const MASK = "••••";
const LOOK = 6_000;

/**
 * Super Admin: couriers as data. A new courier is a definition typed in here, tried out with real keys and switched on:
 * no release, no restart. Every save keeps the version before it, so a bad change is one click to undo.
 */
@Injectable()
export class CouriersAdminService {
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(CourierHttp) private readonly http: CourierHttp, @Inject(ENV) private readonly env: Env, @Inject(ClsService) private readonly cls: ClsService<RequestContext>) {}

  list(): Promise<CourierAdminView[]> {
    return this.db.run("couriers.list", (tx) => this.views(tx));
  }

  async save(key: string, i: CourierSaveInput): Promise<CourierAdminView[]> {
    this.assert();
    const d = i.definition as CourierDefinition;
    if (d.key !== key) throw new AppError("validation_failed", "The key can't change: shops and parcels refer to it.", [{ path: "definition.key", message: "fixed" }]);
    this.usable(d, i.active);
    return this.db.run("couriers.save", async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`courier:${key}`}, 0))::text`;
      const old = await tx.courier.findFirst({ where: { key } });
      if (!old && i.version > 0) throw new AppError("not_found", "Courier not found.");
      if (old && i.version === 0) throw new AppError("already_exists", "A courier with this key exists. Pick another key.", [{ path: "definition.key", message: "taken" }]);
      if (old && old.version !== i.version) throw new AppError("version_conflict", "Someone else changed this courier. Reload and try again.", { version: old.version });
      const by = await this.name(tx), version = (old?.version ?? 0) + 1, data = { name: d.name, definition: d as unknown as JsonInput, version, active: i.active, updatedBy: by };
      if (old) await tx.courier.update({ where: { key }, data });
      else await tx.courier.create({ data: { key, ...data } });
      await tx.courierVersion.create({ data: { key, version, definition: d as unknown as JsonInput, note: i.note, byName: by } });
      // Words that have a meaning now aren't unknown any more.
      const known = (await tx.courierWord.findMany({ where: { courier: key } })).filter((w) => statusAction(d, w.word) !== null).map((w) => w.word);
      if (known.length) await tx.courierWord.deleteMany({ where: { courier: key, word: { in: known } } });
      await this.log(tx, key, old ? "courier.save" : "courier.add", `${d.name}: ${old ? `version ${version}` : "added"}${i.active === (old?.active ?? false) ? "" : i.active ? ", switched on" : ", switched off"}`);
      return this.views(tx);
    });
  }

  /** Off: shops can't connect it or book with it any more; parcels that are on the road are still followed. */
  setActive(key: string, active: boolean): Promise<CourierAdminView[]> {
    this.assert();
    return this.db.run("couriers.active", async (tx) => {
      const row = await tx.courier.findFirst({ where: { key } });
      if (!row) throw new AppError("not_found", "Courier not found.");
      this.usable(row.definition as CourierDefinition, active);
      if (row.active !== active) {
        await tx.courier.update({ where: { key }, data: { active, updatedBy: await this.name(tx) } });
        await this.log(tx, key, "courier.active", `${row.name}: switched ${active ? "on" : "off"}`);
      }
      return this.views(tx);
    });
  }

  versions(key: string): Promise<CourierVersionView[]> {
    return this.db.run("couriers.versions", async (tx) => (await tx.courierVersion.findMany({ where: { key }, orderBy: { version: "desc" }, take: 50 })).map((v) => ({ version: v.version, definition: v.definition as CourierDefinition, note: v.note, at: v.at.toISOString(), by: v.byName })));
  }

  // ── trying it out ─────────────────────────────────────────────────────────────────────
  /** Shows one request with an example parcel, and sends it when asked to. "Book" on a live server books a real parcel. */
  async try(i: CourierTryInput): Promise<CourierTryResult> {
    this.assert();
    const d = i.definition as CourierDefinition, problems = definitionProblems(d, { allowLocal: this.env.COURIER_ALLOW_LOCAL });
    const out: CourierTryResult = { problems, request: null, response: null, ok: null, message: null, read: null, items: null };
    const area = i.level ? d.areas?.find((a) => a.key === i.level) : d.areas?.[0];
    const call: CourierCall | undefined = i.action === "areas" ? area : d[i.action];
    if (!call) return { ...out, message: "This courier has no such request." };
    if (problems.some((p) => p.path.startsWith("baseUrl") || p.path.split(".")[0] === i.action)) return { ...out, ok: false, message: "Fix the marked fields first." };

    const o = i.order, address = o.address ?? SAMPLE_ORDER.address;
    const order = { ...SAMPLE_ORDER, number: `TEST-${Date.now().toString(36).toUpperCase()}`, phone: o.phone ?? SAMPLE_ORDER.phone, name: o.name ?? SAMPLE_ORDER.name, address, cod: o.cod ?? SAMPLE_ORDER.cod, total: o.cod ?? SAMPLE_ORDER.total, weightKg: o.weightKg ?? SAMPLE_ORDER.weightKg };
    const vars: Omit<CourierVars, "token"> = { fields: i.fields, area: i.area, order, phone: order.phone, consignmentId: i.consignmentId ?? "CONSIGNMENT", trackingCode: i.consignmentId ?? "CONSIGNMENT" };
    // Built a second time with the secrets blacked out: what is shown never held them.
    const hidden: Omit<CourierVars, "token"> = { ...vars, fields: Object.fromEntries(d.fields.map((f) => [f.key, f.secret && i.fields[f.key] ? MASK : (i.fields[f.key] ?? `<${f.label}>`)])) };
    const secrets = d.fields.filter((f) => f.secret && (i.fields[f.key] ?? "").length > 3).map((f) => i.fields[f.key]);
    const isLogin = i.action === "login";
    out.request = plainRequest(buildRequest(d, call, { ...hidden, token: d.login ? MASK : undefined }, i.sandbox, isLogin));
    if (!i.send) return out;

    let token: string | undefined;
    if (d.login && !isLogin) {
      const r = await this.ask(buildRequest(d, d.login, vars, i.sandbox, true));
      if (typeof r === "string") return { ...out, ok: false, message: `Sign-in: ${r}` };
      token = readText(r.json, d.login.tokenPath);
      if (!token) return { ...out, ok: false, response: { status: r.status, ms: r.ms, body: show(r.body, secrets) }, message: `Sign-in: ${readError(d, r.json) ?? "no token in the answer"}` };
      secrets.push(token);
    }
    const r = await this.ask(buildRequest(d, call, { ...vars, token }, i.sandbox, isLogin));
    if (typeof r === "string") return { ...out, ok: false, message: r };
    const good = r.status >= 200 && r.status < 300;
    const read = good ? readOut(d, i.action, r.json) : null;
    if (isLogin) {
      const t = readText(r.json, d.login!.tokenPath);
      if (t) secrets.push(t);
    }
    const items = good && i.action === "stores" ? readList(r.json, d.stores!) : good && i.action === "areas" ? readList(r.json, area!) : null;
    const missing = read && Object.values(read).some((v) => v === "") ? Object.entries(read).find(([, v]) => v === "")![0] : null;
    const ok = good && !missing && (!items || items.length > 0);
    return {
      ...out, response: { status: r.status, ms: r.ms, body: show(r.body, secrets) }, ok, read: read && Object.fromEntries(Object.entries(read).map(([k, v]) => [k, show(v, secrets)])), items: items?.slice(0, 300) ?? null,
      message: ok ? null : !good ? (readError(d, r.json) ?? `The courier answered with error ${r.status}.`) : items ? "Nothing found at this place in the answer: check the paths." : `${missing} wasn't found in the answer: check the path.`,
    };
  }

  /** A webhook body pasted by hand: what DevEngine would read from it. */
  tryHook(i: HookTryInput): HookTryResult {
    const d = i.definition as CourierDefinition;
    if (!d.webhook) return { ok: false, message: "This courier has no webhook.", read: null };
    let json: unknown;
    try { json = JSON.parse(i.body); } catch { return { ok: false, message: "This isn't JSON.", read: null }; }
    const r = readWebhook(d, json);
    if (!r) {
      const gap = readPath(json, d.webhook.consignmentPath) === undefined ? "the consignment number" : "the status";
      return { ok: false, message: `${gap} wasn't found: DevEngine would take this for a test call and answer it.`, read: null };
    }
    const read = { "Consignment number": r.consignmentId, Status: r.word, Meaning: r.action ?? "unknown", ...(r.note ? { Note: r.note } : {}), ...(r.at ? { Time: r.at.toISOString() } : {}), ...(r.fee === undefined ? {} : { "Delivery fee (Tk)": String(r.fee / 100) }), ...(r.collected === undefined ? {} : { "Collected (Tk)": String(r.collected / 100) }) };
    return { ok: r.action !== null, message: r.action === null ? `"${r.word}" has no meaning yet: add it to the status words.` : "Understood.", read };
  }

  private async ask(r: CourierRequest) {
    try {
      return await this.http.send(r);
    } catch (e) {
      if (e instanceof NoAnswer) return e.message;
      throw e;
    }
  }

  /** A half-finished courier can be saved while it is off; only a complete one can be on. */
  private usable(d: CourierDefinition, active: boolean): void {
    const all = definitionProblems(d, { allowLocal: this.env.COURIER_ALLOW_LOCAL });
    const stop = active ? all : all.filter((p) => p.path === "key" || p.path === "name" || p.path.startsWith("baseUrl"));
    if (stop.length) throw new AppError("validation_failed", active ? "This courier isn't complete yet." : stop[0].message, stop.map((p) => ({ path: `definition.${p.path}`, message: p.message })));
  }

  private async views(tx: Tx): Promise<CourierAdminView[]> {
    const rows = await tx.courier.findMany({ orderBy: [{ builtIn: "desc" }, { name: "asc" }] });
    const shops = new Map((await tx.courierAccount.groupBy({ by: ["courier"], _count: true })).map((g) => [g.courier, g._count]));
    const words = await tx.courierWord.findMany({ orderBy: { times: "desc" }, take: 500 });
    return rows.map((r) => ({
      key: r.key, definition: r.definition as CourierDefinition, version: r.version, active: r.active, builtIn: r.builtIn, shops: shops.get(r.key) ?? 0, updatedAt: r.updatedAt.toISOString(), updatedBy: r.updatedBy,
      unknownWords: words.filter((w) => w.courier === r.key).slice(0, 30).map((w) => ({ word: w.word, times: w.times, lastAt: w.lastAt.toISOString() })),
    }));
  }
  private assert(): void {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", "settings.edit")) throw new AppError("forbidden", "Your role can't do this.");
  }
  private async name(tx: Tx): Promise<string> {
    const u = await tx.platformUser.findFirst({ where: { id: this.cls.get("userId") }, select: { name: true } });
    return u?.name ?? brandShort();
  }
  private log(tx: Tx, key: string, action: string, summary: string): Promise<void> {
    return audit(tx, { tenantId: null, actorKind: "platform", actorId: this.cls.get("userId"), action, target: `courier:${key}`, details: { summary }, requestId: this.cls.getId() });
  }
}

const plainRequest = (r: CourierRequest) => ({ method: r.method, url: decodeMask(r.url), headers: r.headers, body: r.body === undefined ? undefined : decodeMask(r.body) });
const decodeMask = (s: string) => s.replaceAll(encodeURIComponent(MASK), MASK);
const show = (s: string, secrets: string[]) => secrets.reduce((t, x) => t.replaceAll(x, MASK), s).slice(0, LOOK);

/** What the engine would take from an answer. Empty = needed, and not found. */
function readOut(d: CourierDefinition, action: CourierTryInput["action"], json: unknown): Record<string, string> | null {
  if (action === "login") return { Token: readText(json, d.login!.tokenPath) ? MASK : "", ...optional("Valid for (seconds)", readText(json, d.login!.expiresPath)) };
  if (action === "book") {
    const cid = readText(json, d.book!.consignmentPath), code = readText(json, d.book!.trackingPath) ?? cid;
    return { "Consignment number": cid ?? "", "Tracking number": code ?? "", ...optional("Delivery fee (Tk)", taka(readTaka(json, d.book!.feePath))), ...optional("Tracking page", cid ? (trackingLink(d, { consignmentId: cid, trackingCode: code!, phone: SAMPLE_ORDER.phone }) ?? undefined) : undefined) };
  }
  if (action === "status") {
    const word = readText(json, d.status!.statusPath);
    return { Status: word ?? "", ...optional("Meaning", word && (statusAction(d, word) ?? "unknown: add it to the status words")), ...optional("Delivery fee (Tk)", taka(readTaka(json, d.status!.feePath))), ...optional("Collected (Tk)", taka(readTaka(json, d.status!.collectedPath))) };
  }
  if (action === "history") {
    const r = readHistory(d.history!, json);
    return { Delivered: r ? String(r.delivered) : "", Returned: r ? String(r.returned) : "" };
  }
  return null;
}
const optional = (k: string, v: string | undefined): Record<string, string> => (v ? { [k]: v } : {});
const taka = (p: number | undefined) => (p === undefined ? undefined : String(p / 100));
