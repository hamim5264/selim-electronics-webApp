import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { ExpenseCategoryInput, ExpenseInput, ExpenseQuery, type ExpenseCategoryView, type ExpensePage, type ExpenseView } from "@devengine/contracts/expenses";
import { ReasonInput } from "@devengine/contracts/khata";
import { entryTime } from "@devengine/core/time";
import type { Response } from "express";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { newId } from "../../common/ids.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { lockSession, takeFromDrawer } from "../cash/sessions.js";
import { sendPhoto } from "../khata/khata.module.js";
import { readPhoto, withPhoto } from "../money/photos.js";
import { cursorId } from "../stock/stock.service.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { assertBranches, auditAs, inScope, whoIs, type Who } from "../tenancy/who.js";

const view = (e: NonNullable<Awaited<ReturnType<Tx["expense"]["findFirst"]>>>): ExpenseView => ({
  id: e.id, number: e.number, branchId: e.branchId, categoryId: e.categoryId, amount: Number(e.amount), method: e.method as ExpenseView["method"], fromDrawer: !!e.sessionId, sessionId: e.sessionId, vendor: e.vendor ?? undefined, note: e.note ?? undefined,
  hasReceipt: !!e.photoKey, at: e.at.toISOString(), by: e.byName, voidedAt: e.voidedAt?.toISOString() ?? null, voidReason: e.voidReason ?? undefined,
});
const categoryView = (c: NonNullable<Awaited<ReturnType<Tx["expenseCategory"]["findFirst"]>>>): ExpenseCategoryView => ({ id: c.id, nameEn: c.nameEn, nameBn: c.nameBn, icon: c.icon, archivedAt: c.archivedAt?.toISOString() ?? null });
const day = (d: string) => new Date(`${d}T00:00:00+06:00`);

/** Rent, bills, tea: what the shop spends besides stock. A mistake is cancelled with a reason, never deleted. */
@Injectable()
export class ExpensesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly files: FileStorage) {}

  list(who: Who, q: ExpenseQuery): Promise<ExpensePage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const and: object[] = [inScope(who)];
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.categoryId) and.push({ categoryId: q.categoryId });
    if (q.from) and.push({ at: { gte: day(q.from) } });
    if (q.to) and.push({ at: { lt: new Date(day(q.to).getTime() + 86_400_000) } });
    return this.db.run(async (tx) => {
      const after = q.cursor ? await tx.expense.findFirst({ where: { id: cursorId(q.cursor) }, select: { id: true, at: true } }) : null;
      const rows = await tx.expense.findMany({ where: { AND: after ? [...and, { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] }] : and }, orderBy: [{ at: "desc" }, { id: "desc" }], take: q.limit + 1 });
      const sum = after ? null : await tx.expense.aggregate({ where: { AND: [...and, { voidedAt: null }] }, _sum: { amount: true } });
      return { items: rows.slice(0, q.limit).map(view), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null, total: sum && Number(sum._sum.amount ?? 0) };
    });
  }

  add(who: Who, i: ExpenseInput): Promise<ExpenseView> {
    const at = entryTime(i.date, new Date());
    if (!at) throw new AppError("validation_failed", "The date can't be in the future.", [{ path: "date", message: "future" }]);
    return withPhoto(this.files, who.tenantId, i.receipt, (photoKey) => this.db.run(async (tx) => {
      if (!(await tx.expenseCategory.count({ where: { id: i.categoryId, archivedAt: null } }))) throw new AppError("not_found", "Pick a category.", [{ path: "categoryId", message: "unknown" }]);
      await assertBranches(tx, who, [i.branchId]);
      if (i.sessionId && (await takeFromDrawer(tx, who, i.sessionId, i.amount)).branch_id !== i.branchId) throw new AppError("validation_failed", "That register is at another branch.", [{ path: "sessionId", message: "branch" }]);
      const number = await nextDocNumber(tx, who.tenantId, "expense");
      const row = await tx.expense.create({
        data: {
          id: newId(), tenantId: who.tenantId, number, branchId: i.branchId, categoryId: i.categoryId, amount: BigInt(i.amount), method: i.method, sessionId: i.sessionId, vendor: i.vendor ?? null, note: i.note ?? null, photoKey, at,
          byId: who.userId, byName: who.name,
        },
      });
      await auditAs(tx, who, "expense.add", `expense:${row.id}`, { number, amount: i.amount, method: i.method, drawer: !!i.sessionId });
      return view(row);
    }));
  }

  void(who: Who, id: string, i: ReasonInput): Promise<ExpenseView> {
    return this.db.run(async (tx) => {
      const found = await tx.expense.findFirst({ where: { id, ...inScope(who) }, include: { advance: { select: { id: true } }, payLine: { select: { runId: true } }, accountEntry: { select: { number: true } } } });
      if (!found) throw new AppError("not_found", "Expense not found.");
      if (found.advance) throw new AppError("validation_failed", "This is a salary advance. Cancel it under Staff → Payroll.", { reason: "salary_advance" });
      if (found.payLine) throw new AppError("validation_failed", "This is a paid salary. It can't be cancelled.", { reason: "salary" });
      if (found.accountEntry) throw new AppError("validation_failed", `This is the charge of ${found.accountEntry.number}. Undo that entry under Accounts.`, { reason: "account_entry" });
      // The drawer first, then the expense: the same order as paying one.
      if (found.sessionId && (await lockSession(tx, found.sessionId, "share")).status !== "open") throw new AppError("validation_failed", "Its register session is closed: record a cash-in instead.", { reason: "session_closed" });
      const { count } = await tx.expense.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidReason: i.reason, voidedBy: who.name } });
      if (!count) throw new AppError("version_conflict", "This expense is already cancelled.");
      await auditAs(tx, who, "expense.void", `expense:${id}`, { number: found.number, amount: Number(found.amount) });
      return view((await tx.expense.findFirst({ where: { id } }))!);
    });
  }

  async receipt(who: Who, id: string): Promise<Buffer> {
    return readPhoto(this.files, (await this.db.run((tx) => tx.expense.findFirst({ where: { id, ...inScope(who) }, select: { photoKey: true } })))?.photoKey);
  }

  categories(): Promise<ExpenseCategoryView[]> {
    return this.db.run(async (tx) => (await tx.expenseCategory.findMany({ orderBy: { id: "asc" } })).map(categoryView));
  }

  async saveCategory(who: Who, i: ExpenseCategoryInput, id?: string): Promise<ExpenseCategoryView> {
    const data = { nameEn: i.nameEn, nameBn: i.nameBn || i.nameEn, icon: i.icon, archivedAt: i.archived ? new Date() : null };
    try {
      return await this.db.run(async (tx) => {
        if (id && !(await tx.expenseCategory.count({ where: { id } }))) throw new AppError("not_found", "Category not found.");
        return categoryView(id ? await tx.expenseCategory.update({ where: { id }, data }) : await tx.expenseCategory.create({ data: { id: newId(), tenantId: who.tenantId, ...data } }));
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "That category exists.", [{ path: "nameEn", message: "taken" }]);
      throw e;
    }
  }
}

const EDIT = { feature: "expenses.core", permission: "expenses.edit", write: true } as const;

@Controller("t/:slug")
export class ExpensesController {
  constructor(@Inject(ExpensesService) private readonly svc: ExpensesService) {}

  @TenantRoute({ permission: "expenses.view" })
  @Get("expenses")
  list(@Req() req: TenantRequest, @Query(new ZodPipe(ExpenseQuery)) q: ExpenseQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute({ feature: "expenses.core", permission: "expenses.create", write: true, money: true })
  @Idempotent()
  @Post("expenses")
  add(@Req() req: TenantRequest, @Body(new ZodPipe(ExpenseInput)) body: ExpenseInput) {
    return this.svc.add(whoIs(req), body);
  }

  @TenantRoute({ permission: "expenses.edit", write: true, money: true })
  @Idempotent()
  @Post("expenses/:id/void")
  @HttpCode(200)
  void(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReasonInput)) body: ReasonInput) {
    return this.svc.void(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "expenses.view" })
  @Get("expenses/:id/receipt")
  async receipt(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.svc.receipt(whoIs(req), id));
  }

  @TenantRoute({ permission: "expenses.view" })
  @Get("expense-categories")
  categories() {
    return this.svc.categories();
  }

  @TenantRoute(EDIT)
  @Post("expense-categories")
  createCategory(@Req() req: TenantRequest, @Body(new ZodPipe(ExpenseCategoryInput)) body: ExpenseCategoryInput) {
    return this.svc.saveCategory(whoIs(req), body);
  }

  @TenantRoute(EDIT)
  @Put("expense-categories/:id")
  updateCategory(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ExpenseCategoryInput)) body: ExpenseCategoryInput) {
    return this.svc.saveCategory(whoIs(req), body, id);
  }
}

@Module({ controllers: [ExpensesController], providers: [ExpensesService, IdempotencyInterceptor] })
export class ExpensesModule {}
