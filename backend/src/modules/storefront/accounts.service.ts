import { Inject, Injectable } from "@nestjs/common";
import { searchText } from "@devengine/core/stock";
import type { StoreAccount, StoreOtpInput, StoreOtpSent, StoreOtpVerifyInput } from "@devengine/contracts/storefront";
import { TokenService } from "../../common/auth/token.service.js";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { OtpService, storePurpose } from "../auth/otp.service.js";
import { lockSms, priceSms, refundSms, takeSms } from "../khata/sms-credit.js";
import { findOrders, readCouriers } from "../orders/order-view.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { listShown, publicProduct, shelfOf } from "./catalogue.js";
import { latestStep, orderView, readStore } from "./checkout.service.js";
import type { Buyer, StoreVisit } from "./store-guard.js";
import type { AvatarView } from "@devengine/contracts/pictures";
import { mediaUrl } from "../../storage/media-url.js";
import { swapPicture } from "../files/pictures.js";

const TICKET_SEC = 30 * 60;
export const SESSION_MS = 90 * 86_400_000;
const mask = (phone: string) => `${phone.slice(0, 3)}••••${phone.slice(-3)}`;

/** Codes by SMS, and what a customer has on the shop's website: orders, addresses, a wish list. One account per shop. */
@Injectable()
export class AccountsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(OtpService) private readonly otp: OtpService, @Inject(TokenService) private readonly tokens: TokenService, @Inject(FileStorage) private readonly storage: FileStorage) {}

  async send(v: StoreVisit, i: StoreOtpInput, ip: string | undefined): Promise<StoreOtpSent> {
    if (i.purpose === "login") await this.assertAccounts(v);
    const { id, name } = await this.charge(v, i.phone);
    const r = await this.otp.sendForStore(`+88${i.phone}`, v.tenantId, i.purpose, name, ip).catch(async (e: unknown) => {
      await this.refund(v, id); // the code wasn't sent
      throw e;
    });
    return { retryAfter: r.retryAfter, devCode: r.devCode };
  }

  async verify(v: StoreVisit, i: StoreOtpVerifyInput): Promise<{ ticket: string | null; session: string | null }> {
    await this.otp.consume(`+88${i.phone}`, storePurpose(v.tenantId, i.purpose), i.code);
    if (i.purpose === "checkout") return { ticket: await this.tokens.sign({ sub: i.phone, aud: "store_otp", sid: v.tenantId }, TICKET_SEC), session: null };
    if (i.purpose === "subscribe") {
      await this.db.run((tx) => this.subscribe(tx, v.tenantId, i.phone));
      return { ticket: null, session: null };
    }
    await this.assertAccounts(v);
    const token = newOpaqueToken();
    await this.db.run(async (tx) => {
      const c = await tx.storeCustomer.upsert({ where: { tenantId_phone: { tenantId: v.tenantId, phone: i.phone } }, create: { id: newId(), tenantId: v.tenantId, phone: i.phone }, update: { lastLogin: new Date() } });
      await tx.storeSession.deleteMany({ where: { storeCustomerId: c.id, expiresAt: { lt: new Date() } } });
      await tx.storeSession.create({ data: { tenantId: v.tenantId, tokenHash: sha256(token), storeCustomerId: c.id, expiresAt: new Date(Date.now() + SESSION_MS) } });
    });
    return { ticket: null, session: token };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.db.run((tx) => tx.storeSession.deleteMany({ where: { tokenHash: sha256(token) } }));
  }

  account(v: StoreVisit): Promise<StoreAccount> {
    const b = signedIn(v);
    return this.db.run(async (tx) => {
      const c = await tx.customer.findFirst({ where: { phone: `+88${b.phone}`, archivedAt: null }, select: { nameEn: true, nameBn: true, balance: { select: { points: true } } } });
      const orders = await findOrders(tx, { phone: b.phone }, 50), couriers = await readCouriers(tx), settings = await readSettings(tx, v.tenantId);
      const wishes = (await tx.wishlistItem.findMany({ where: { storeCustomerId: b.id }, orderBy: { at: "desc" }, take: 60, select: { productId: true } })).map((w) => w.productId);
      const shown = wishes.length ? await listShown(tx, await shelfOf(tx, v.who, settings), { ids: wishes, limit: 60 }) : [];
      return {
        phone: b.phone, avatar: mediaUrl((await tx.storeCustomer.findFirst({ where: { id: b.id }, select: { avatarKey: true } }))?.avatarKey), name: c?.nameEn ?? null, nameBn: c?.nameBn ?? null, points: v.who.has("promo.loyalty") && settings.loyalty.value.loyalty.enabled ? (c?.balance?.points ?? 0) : null,
        addresses: (await tx.storeAddress.findMany({ where: { storeCustomerId: b.id }, orderBy: [{ usedAt: "desc" }, { id: "desc" }] })).map((a) => ({ id: a.id, name: a.name, phone: a.phone, district: a.district, upazila: a.upazila, line: a.line })), wishlist: shown.map((r) => publicProduct(this.storage, r)),
        orders: orders.map((o) => { const x = orderView(o, [], couriers); return { orderNo: x.orderNo, token: x.token, placedAt: x.placedAt, pieces: x.items.reduce((n, l) => n + l.qty, 0), total: x.total, status: x.status, step: latestStep(x) }; }),
      };
    });
  }

  /** Their photo on this shop's website; the shop sees it in its customer list. `bytes` null removes it. */
  async setAvatar(v: StoreVisit, bytes: Buffer | null): Promise<AvatarView> {
    const b = signedIn(v);
    const key = await swapPicture(this.storage, v.tenantId, bytes, "avatar", (avatarKey) =>
      this.db.run(async (tx) => {
        const before = await tx.storeCustomer.findFirst({ where: { id: b.id }, select: { avatarKey: true } });
        await tx.storeCustomer.update({ where: { id: b.id }, data: { avatarKey } });
        return before?.avatarKey;
      }));
    return { avatar: mediaUrl(key) };
  }

  wish(v: StoreVisit, productId: string, on: boolean): Promise<void> {
    const b = signedIn(v);
    return this.db.run(async (tx) => {
      if (!on) return void (await tx.wishlistItem.deleteMany({ where: { storeCustomerId: b.id, productId } }));
      if (!(await tx.product.count({ where: { id: productId, onlinePublished: true, archivedAt: null, parentId: null } }))) throw new AppError("not_found", "Product not found.");
      if ((await tx.wishlistItem.count({ where: { storeCustomerId: b.id } })) >= 200) throw new AppError("validation_failed", "Your wish list is full.");
      await tx.wishlistItem.createMany({ data: [{ tenantId: v.tenantId, storeCustomerId: b.id, productId }], skipDuplicates: true });
    });
  }
  async forget(v: StoreVisit, addressId: string): Promise<void> {
    const b = signedIn(v);
    await this.db.run((tx) => tx.storeAddress.deleteMany({ where: { id: addressId, storeCustomerId: b.id } }));
  }

  private async assertAccounts(v: StoreVisit): Promise<void> {
    if (!v.who.has("storefront.customer_accounts") || (await this.db.run(readStore))?.accounts === false) throw new AppError("validation_failed", "This shop has no customer accounts.", { reason: "accounts_off" });
  }

  /** A code is an SMS of the shop: it counts like every other one. The code itself is never written down. */
  private async charge(v: StoreVisit, phone: string): Promise<{ id: string; name: string }> {
    const id = newId();
    const r = await this.db.run(async (tx) => {
      await lockSms(tx, v.tenantId);
      const price = await priceSms(tx, 1, v.who.max("limit.sms_month")), now = new Date();
      await tx.message.create({ data: { id, tenantId: v.tenantId, byId: null, byName: v.who.name, channel: "sms", to: mask(phone), kind: "otp", body: "Code for the website", segments: 1, credits: price?.credits ?? 0, status: price ? "sent" : "blocked_limit", sendAt: now, sentAt: price ? now : null, at: now } });
      if (price) await takeSms(tx, { tenantId: v.tenantId, byName: v.who.name }, { id, segments: 1, credits: price.credits }, price.used);
      return { full: !price, name: (await readSettings(tx, v.tenantId)).business.value.nameEn };
    });
    if (r.full) throw new AppError("unavailable", "This shop can't send codes right now. Please call the shop to order.", { reason: "sms_limit" });
    return { id, name: r.name };
  }
  private refund(v: StoreVisit, id: string): Promise<void> {
    return this.db.run((tx) => refundSms(tx, v.tenantId, id));
  }
  private async subscribe(tx: Tx, tenantId: string, phone: string): Promise<void> {
    const at = `+88${phone}`;
    const { count } = await tx.customer.updateMany({ where: { phone: at }, data: { optInSms: true, archivedAt: null } });
    if (!count) await tx.customer.createMany({ data: [{ id: newId(), tenantId, nameEn: phone, phone: at, optInSms: true, searchText: searchText(phone, at), tags: ["newsletter"] }], skipDuplicates: true });
  }
}

export function signedIn(v: StoreVisit): Buyer {
  if (!v.buyer) throw new AppError("unauthenticated", "Please sign in.");
  return v.buyer;
}
