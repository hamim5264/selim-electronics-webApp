import { Body, Controller, Get, Inject, Injectable, Module, Param, ParseUUIDPipe, Post, Query, Req, Res } from "@nestjs/common";
import { UsedInput, UsedQuery, type UsedCheck, type UsedPage, type UsedView } from "@devengine/contracts/used-goods";
import { cleanSerial, imeiProblem } from "@devengine/core/imei";
import { searchText } from "@devengine/core/stock";
import { normPhone } from "@devengine/core/team/permissions";
import type { Response } from "express";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { newId } from "../../common/ids.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { takeFromDrawer } from "../cash/sessions.js";
import { sendPhoto } from "../khata/khata.module.js";
import { byWho, postSupplier } from "../money/ledgers.js";
import { readPhoto, withPhoto } from "../money/photos.js";
import { nameOf } from "../sales/goods.js";
import { findSerials, sameNumber, serialRow } from "../stock/serials.service.js";
import { StockBook } from "../stock/stock-book.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { assertBranches, auditAs, inScope, whoIs, type Who } from "../tenancy/who.js";

const WITH = { product: { select: { nameEn: true, attributes: true, parent: { select: { nameEn: true } } } }, serial: { select: { status: true } }, grn: { select: { number: true } } };
const find = (tx: Tx, where: object, take: number) => tx.usedPurchase.findMany({ where, include: WITH, orderBy: [{ at: "desc" }, { id: "desc" }], take });
type Row = Awaited<ReturnType<typeof find>>[number];
/** The national ID of a seller is for people who buy, not for everybody who may look at purchases. */
const seesNid = (who: Who) => who.can("purchases.create") || who.can("purchases.edit");
const view = (who: Who, u: Row): UsedView => ({
  id: u.id, number: u.number, branchId: u.branchId, productId: u.productId, productName: nameOf(u.product), serial: u.serialNo, serialId: u.serialId, serialStatus: u.serial?.status ?? null, grade: u.grade as UsedView["grade"], condition: u.condition,
  price: who.seesCost ? Number(u.price) : null, method: u.method as UsedView["method"], reference: u.reference, fromDrawer: !!u.sessionId,
  seller: { name: u.sellerName, phone: u.sellerPhone, nid: seesNid(who) ? u.sellerNid : null, address: seesNid(who) ? u.sellerAddress : null }, hasNidPhoto: !!u.nidPhoto, hasItemPhoto: !!u.itemPhoto, note: u.note, grnNumber: u.grn.number, at: u.at.toISOString(), by: u.byName,
});
const HERE = ["in_stock", "in_transfer", "picked", "in_service"];
/** Everybody who sells a used phone is one supplier in the books: the bill and the payment cancel out, so nobody is owed anything. */
const PEOPLE = { name: "Used goods (people)", phone: "00000" };
const dhaka = (d: string) => new Date(`${d}T00:00:00+06:00`);

@Injectable()
export class UsedGoodsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly files: FileStorage) {}

  list(who: Who, q: UsedQuery): Promise<UsedPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const and: object[] = [inScope(who), ...searchText(q.q ?? "").split(" ").filter(Boolean).map((w) => ({ searchText: { contains: w } }))];
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.from) and.push({ at: { gte: dhaka(q.from) } });
    if (q.to) and.push({ at: { lt: new Date(dhaka(q.to).getTime() + 86_400_000) } });
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await find(tx, { AND: after ? [...and, { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] }] : and }, q.limit + 1);
      const sum = after ? null : await tx.usedPurchase.aggregate({ where: { AND: and }, _count: true, _sum: { price: true } }), last = rows.length > q.limit ? rows[q.limit - 1] : null;
      return { items: rows.slice(0, q.limit).map((u) => view(who, u)), nextCursor: last && timeCursor(last.at, last.id), total: sum && { count: sum._count, amount: who.seesCost ? Number(sum._sum.price ?? 0) : null } };
    });
  }

  get(who: Who, id: string): Promise<UsedView> {
    return this.db.run(async (tx) => view(who, await this.one(tx, who, id)));
  }
  private async one(tx: Tx, who: Who, id: string): Promise<Row> {
    const [u] = await find(tx, { id, ...inScope(who) }, 1);
    if (!u) throw new AppError("not_found", "Purchase not found.");
    return u;
  }

  /** Opening somebody's ID is written down: who looked, at which purchase. */
  async photo(who: Who, id: string, what: "nid" | "item"): Promise<Buffer> {
    const key = await this.db.run(async (tx) => {
      const u = await this.one(tx, who, id);
      if (what === "item") return u.itemPhoto;
      if (!seesNid(who)) throw new AppError("forbidden", "Your role can't open ID photos.", { permission: "purchases.create" });
      if (u.nidPhoto) await auditAs(tx, who, "used.nid_open", `used:${id}`, { number: u.number });
      return u.nidPhoto;
    });
    return readPhoto(this.files, key);
  }

  /** What the shop knows about this number. Pieces at other branches count too: it can't be in two places. */
  check(who: Who, serial: string): Promise<UsedCheck> {
    const no = cleanSerial(serial);
    if (!no) return Promise.resolve({ imei: null, inStock: null, known: [], boughtBefore: [] });
    return this.db.run(async (tx) => {
      const rows = await findSerials(tx, { id: { in: await sameNumber(tx, no) } }), here = rows.find((s) => HERE.includes(s.status));
      const before = await tx.usedPurchase.findMany({ where: { serialNo: { equals: no, mode: "insensitive" } }, select: { id: true, number: true, at: true }, orderBy: { at: "desc" }, take: 10 });
      return { imei: imeiProblem(no), inStock: here ? serialRow(who, here) : null, known: rows.filter((s) => s !== here).map((s) => serialRow(who, s)), boughtBefore: before.map((b) => ({ ...b, at: b.at.toISOString() })) };
    });
  }

  /**
   * Buys one piece: stock in with its cost and serial, the bill and the payment in the supplier's ledger (cash out of the
   * drawer), and who sold it. All of it or nothing. Locks: the number → the drawer → stock → the supplier → numbers.
   */
  buy(who: Who, i: UsedInput): Promise<UsedView> {
    const serial = i.serial ? cleanSerial(i.serial) : null;
    return withPhoto(this.files, who.tenantId, i.nidPhoto, (nidPhoto) => withPhoto(this.files, who.tenantId, i.itemPhoto, (itemPhoto) => this.db.run(async (tx) => {
      await assertBranches(tx, who, [i.branchId]);
      if (serial) await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`serial:${who.tenantId}:${serial.toUpperCase()}`}, 0))::text`;
      if (i.sessionId && (await takeFromDrawer(tx, who, i.sessionId, i.price)).branch_id !== i.branchId) throw new AppError("validation_failed", "That register is at another branch.", [{ path: "sessionId", message: "wrong" }]);
      const book = await StockBook.open(tx, who, [i.productId], [i.branchId]), p = book.product(i.productId), at = book.now;
      if (p.archivedAt) throw new AppError("validation_failed", `${p.nameEn} is no longer sold.`, [{ path: "productId", message: "wrong" }]);
      if (p.tracking === "batch") throw new AppError("validation_failed", "A product with batches can't be bought used.", [{ path: "productId", message: "wrong" }]);
      if (p.tracking === "serial" && !serial) throw new AppError("validation_failed", "Enter the serial or IMEI.", [{ path: "serial", message: "wrong" }]);
      const known = serial ? await tx.serial.findMany({ where: { id: { in: await sameNumber(tx, serial) } } }) : [];
      if (known.some((s) => HERE.includes(s.status))) throw new AppError("already_exists", `${serial} is already in stock.`, [{ path: "serial", message: "in stock" }]);

      const supplierId = await this.people(tx, who), grnId = newId(), price = BigInt(i.price);
      const grnNumber = await nextDocNumber(tx, who.tenantId, "grn", at), payNumber = await nextDocNumber(tx, who.tenantId, "supplier_payment", at), number = await nextDocNumber(tx, who.tenantId, "used", at);
      await tx.grn.create({ data: { id: grnId, tenantId: who.tenantId, number: grnNumber, supplierId, branchId: i.branchId, charges: [], total: price, note: number, byId: who.userId, byName: who.name, at } });
      await tx.grnLine.create({ data: { tenantId: who.tenantId, grnId, pos: 0, productId: p.id, qty: 1, cost: price, landedCost: price, serials: p.tracking === "serial" ? [serial!] : [] } });
      let serialId: string | null = null;
      if (p.tracking === "serial") {
        // A piece we sold before comes back as itself, so its story goes on.
        const old = known.find((s) => s.productId === p.id);
        if (old) {
          serialId = old.id;
          const { count } = await tx.serial.updateMany({ where: { id: old.id, status: old.status }, data: { status: "in_stock", branchId: i.branchId, grnId, saleId: null, warrantyUntil: null } });
          if (!count) throw new AppError("version_conflict", `${serial} was just changed by somebody else. Try again.`);
        } else [serialId] = await book.addSerials(p.id, i.branchId, [serial!], grnId);
      }
      book.post({ productId: p.id, branchId: i.branchId, qty: 1, unitCost: i.price, reason: "grn", refType: "grn", refId: grnId, serialIds: serialId ? [serialId] : [] });
      await book.close();
      const by = byWho(who), common = { supplierId, branchId: i.branchId, at };
      await postSupplier(tx, by, { ...common, kind: "bill", amount: i.price, number: grnNumber, refId: grnId });
      await postSupplier(tx, by, { ...common, kind: "payment", amount: i.price, number: payNumber, refId: grnId, method: i.method, reference: i.reference, sessionId: i.sessionId, note: number });
      const id = newId(), phone = normPhone(i.seller.phone) ?? i.seller.phone;
      await tx.usedPurchase.create({
        data: {
          id, tenantId: who.tenantId, number, branchId: i.branchId, productId: p.id, grnId, supplierId, serialId, serialNo: serial, grade: i.grade, condition: i.condition ?? null, price, method: i.method, reference: i.reference ?? null, sessionId: i.sessionId,
          sellerName: i.seller.name, sellerPhone: phone, sellerNid: i.seller.nid, sellerAddress: i.seller.address ?? null, nidPhoto, itemPhoto, note: i.note ?? null, searchText: searchText(number, i.seller.name, phone, serial, p.nameEn), byId: who.userId, byName: who.name, at,
        },
      });
      await auditAs(tx, who, "used.buy", `used:${id}`, { number, amount: i.price, method: i.method, drawer: !!i.sessionId });
      return view(who, await this.one(tx, who, id));
    }, { timeout: 30_000 })));
  }

  private async people(tx: Tx, who: Who): Promise<string> {
    const where = { name: PEOPLE.name, phone: PEOPLE.phone };
    const have = await tx.supplier.findFirst({ where, select: { id: true }, orderBy: { id: "asc" } });
    if (have) return have.id;
    await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`used-supplier:${who.tenantId}`}, 0))::text`;
    const now = await tx.supplier.findFirst({ where, select: { id: true }, orderBy: { id: "asc" } });
    return now?.id ?? (await tx.supplier.create({ data: { id: newId(), tenantId: who.tenantId, ...PEOPLE } })).id;
  }
}

const VIEW = { permission: "purchases.view" } as const;

@Controller("t/:slug/used-goods")
export class UsedGoodsController {
  constructor(@Inject(UsedGoodsService) private readonly svc: UsedGoodsService) {}

  @TenantRoute(VIEW)
  @Get()
  list(@Req() req: TenantRequest, @Query(new ZodPipe(UsedQuery)) q: UsedQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute({ permission: "purchases.create" })
  @Get("check")
  check(@Req() req: TenantRequest, @Query("serial") serial?: string) {
    return this.svc.check(whoIs(req), String(serial ?? "").slice(0, 80));
  }

  @TenantRoute(VIEW)
  @Get(":id")
  get(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(whoIs(req), id);
  }

  @TenantRoute({ feature: "purchases.used_goods", permission: "purchases.create", write: true, money: true })
  @Idempotent()
  @Post()
  buy(@Req() req: TenantRequest, @Body(new ZodPipe(UsedInput)) body: UsedInput) {
    return this.svc.buy(whoIs(req), body);
  }

  @TenantRoute(VIEW)
  @Get(":id/photo/nid")
  async nidPhoto(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.svc.photo(whoIs(req), id, "nid"));
  }

  @TenantRoute(VIEW)
  @Get(":id/photo/item")
  async itemPhoto(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.svc.photo(whoIs(req), id, "item"));
  }
}

@Module({ controllers: [UsedGoodsController], providers: [UsedGoodsService, IdempotencyInterceptor] })
export class UsedGoodsModule {}
