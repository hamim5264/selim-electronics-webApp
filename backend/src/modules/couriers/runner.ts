import { Inject, Injectable } from "@nestjs/common";
import {
  buildRequest, readError, readHistory, readList, readPath, readTaka, readText, statusAction, type CourierCall, type CourierDefinition, type CourierOption, type CourierVars, type StatusAction,
} from "@devengine/core/couriers/definition";
import { SecretBox } from "../../common/crypto/secretbox.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { ENV, type Env } from "../../config/env.js";
import { RedisService } from "../../redis/redis.module.js";
import { CourierHttp, NoAnswer, type Answer } from "./http.js";

/** A courier with one shop's keys. */
export type Session = { tenantId: string; def: CourierDefinition; sandbox: boolean; fields: Record<string, string> };
/** refused: the courier said no, nothing happened. unsure: nobody knows whether it worked. */
export type Outcome<T> = { ok: true; value: T } | { ok: false; kind: "refused" | "unsure"; /** the keys are wrong */ auth: boolean; message: string; status?: number };
export type Booked = { consignmentId: string; trackingCode: string; fee?: number };
export type Tracked = { word: string; action: StatusAction | null; fee?: number; collected?: number };

const TOKEN_TTL = 3_000;
const LIST_TTL = 86_400;

/** Runs a courier definition: the same few steps for every courier, so none has code of its own. */
@Injectable()
export class CourierRunner {
  private readonly box: SecretBox;

  constructor(@Inject(ENV) env: Env, @Inject(CourierHttp) private readonly http: CourierHttp, @Inject(RedisService) private readonly redis: RedisService) {
    this.box = new SecretBox(env.APP_ENCRYPTION_KEY);
  }

  /** A harmless request that only works with good keys. Nothing to ask = nothing is wrong. */
  async test(s: Session): Promise<Outcome<null>> {
    const call = s.def.test ?? s.def.stores;
    if (call) {
      const r = await this.call(s, call, {}, true);
      return r.ok ? { ok: true, value: null } : r;
    }
    const t = await this.token(s, true);
    return t.ok ? { ok: true, value: null } : t;
  }

  async stores(s: Session, fresh = false): Promise<Outcome<CourierOption[]>> {
    const at = s.def.stores;
    if (!at) return { ok: true, value: [] };
    const r = await this.call(s, at, {}, fresh);
    return r.ok ? { ok: true, value: readList(r.value.json, at) } : r;
  }

  /** Areas rarely change and some couriers have thousands: kept for a day, the same for every shop. */
  async areas(s: Session, level: string, area: Record<string, string>): Promise<Outcome<CourierOption[]>> {
    const at = s.def.areas?.find((a) => a.key === level);
    if (!at) return { ok: true, value: [] };
    const key = `courier:areas:${s.def.key}:${s.sandbox}:${sha256(JSON.stringify([at, area]))}`;
    const had = await this.redis.client.get(key);
    if (had) return { ok: true, value: JSON.parse(had) as CourierOption[] };
    const r = await this.call(s, at, { area });
    if (!r.ok) return r;
    const items = readList(r.value.json, at).sort((a, b) => a.name.localeCompare(b.name));
    if (items.length) await this.redis.client.set(key, JSON.stringify(items), "EX", LIST_TTL);
    return { ok: true, value: items };
  }

  async book(s: Session, vars: Pick<CourierVars, "order" | "area">): Promise<Outcome<Booked>> {
    const at = s.def.book!;
    const r = await this.call(s, at, vars);
    if (!r.ok) return r;
    const consignmentId = readText(r.value.json, at.consignmentPath);
    if (consignmentId) return { ok: true, value: { consignmentId, trackingCode: readText(r.value.json, at.trackingPath) ?? consignmentId, fee: readTaka(r.value.json, at.feePath) } };
    // Some couriers answer 200 and put the trouble in the text.
    const inside = Number(readText(r.value.json, "status,code,status_code"));
    const said = readError(s.def, r.value.json);
    if (inside >= 400 || readPath(r.value.json, ["errors", ...(s.def.errorPaths ?? [])].join(",")) !== undefined) return { ok: false, kind: "refused", auth: inside === 401, message: said ?? "The courier refused the parcel." };
    return { ok: false, kind: "unsure", auth: false, message: said ?? "The courier answered without a consignment number." };
  }

  async track(s: Session, consignmentId: string): Promise<Outcome<Tracked>> {
    const at = s.def.status!;
    const r = await this.call(s, at, { consignmentId });
    if (!r.ok) return r;
    const word = readText(r.value.json, at.statusPath);
    if (!word) return { ok: false, kind: "refused", auth: false, message: readError(s.def, r.value.json) ?? "The courier sent no status." };
    return { ok: true, value: { word, action: statusAction(s.def, word), fee: readTaka(r.value.json, at.feePath), collected: readTaka(r.value.json, at.collectedPath) } };
  }

  /** How parcels to this number ended at the courier, over all its shops. */
  async history(s: Session, phone: string): Promise<Outcome<{ delivered: number; returned: number }>> {
    const at = s.def.history!, r = await this.call(s, at, { phone });
    if (!r.ok) return r;
    const value = readHistory(at, r.value.json);
    return value ? { ok: true, value } : { ok: false, kind: "refused", auth: false, message: readError(s.def, r.value.json) ?? "The courier sent no counts." };
  }

  async cancel(s: Session, consignmentId: string): Promise<Outcome<null>> {
    const r = await this.call(s, s.def.cancel!, { consignmentId });
    return r.ok ? { ok: true, value: null } : r;
  }

  private async call(s: Session, call: CourierCall, vars: Omit<CourierVars, "fields" | "token">, fresh = false): Promise<Outcome<Answer>> {
    for (let again = fresh; ; again = true) {
      const token = await this.token(s, again);
      if (!token.ok) return token;
      const r = await this.send(s, buildRequest(s.def, call, { ...vars, fields: s.fields, token: token.value }, s.sandbox));
      // A token that ran out early: sign in once more. The refused request did nothing.
      if (!r.ok && r.auth && s.def.login && !again) continue;
      return r;
    }
  }

  private async send(s: Session, request: ReturnType<typeof buildRequest>): Promise<Outcome<Answer>> {
    let a: Answer;
    try {
      a = await this.http.send(request);
    } catch (e) {
      if (!(e instanceof NoAnswer)) throw e;
      return { ok: false, kind: e.sent ? "unsure" : "refused", auth: false, message: e.message };
    }
    if (a.status >= 200 && a.status < 300) return { ok: true, value: a };
    const auth = a.status === 401 || a.status === 403;
    const message = readError(s.def, a.json) ?? (auth ? "The courier refused the keys." : a.status === 429 ? "The courier is busy: try again in a minute." : `The courier answered with error ${a.status}.`);
    return { ok: false, kind: a.status >= 500 ? "unsure" : "refused", auth, message, status: a.status };
  }

  /** For couriers that swap the keys for a token. Kept encrypted until shortly before it runs out. */
  private async token(s: Session, fresh = false): Promise<Outcome<string | undefined>> {
    const at = s.def.login;
    if (!at) return { ok: true, value: undefined };
    const key = `courier:token:${s.tenantId}:${s.def.key}:${s.sandbox}:${sha256(JSON.stringify([at, s.fields]))}`;
    const had = fresh ? null : await this.redis.client.get(key);
    if (had) {
      try { return { ok: true, value: this.box.open(had) }; } catch { /* stored with an older key: sign in again */ }
    }
    const r = await this.send(s, buildRequest(s.def, at, { fields: s.fields }, s.sandbox, true));
    // Nothing was booked by a failed sign-in, whatever went wrong.
    if (!r.ok) return { ...r, kind: "refused", auth: r.auth || r.status === 400 || r.status === 422 };
    const token = readText(r.value.json, at.tokenPath);
    if (!token) return { ok: false, kind: "refused", auth: true, message: readError(s.def, r.value.json) ?? "The courier sent no token." };
    const life = Number(readText(r.value.json, at.expiresPath)) || at.ttl || TOKEN_TTL;
    await this.redis.client.set(key, this.box.seal(token), "EX", Math.min(86_400, Math.max(30, Math.floor(life * 0.9))));
    return { ok: true, value: token };
  }
}
