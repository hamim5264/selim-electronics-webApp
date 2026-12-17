import { Inject, Injectable } from "@nestjs/common";
import { DELETION_WAIT_DAYS, type DeletionInput, type ShopCare, type ShopDeletionView, type ShopExportView, type ShopNoteView } from "@devengine/contracts/shop-care";
import { platformRoleCan, type PlatformPermission } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, storeUrl, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { FileStorage } from "../../storage/storage.js";
import { SigninReset } from "../auth/signin-reset.js";
import { PeopleMessages, deliveryView } from "../outbox/people-messages.js";
import { EXPORT_KEEP_MS } from "../shop-care/shop-export.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { roleOf } from "../tenancy/roles.js";
import { ROLE_LABEL } from "./audit-view.js";
import { brandShort } from "../../common/brand.js";
import { mediaUrl } from "../../storage/media-url.js";

type NoteRow = { id: string; body: string; pinned: boolean; authorName: string; at: Date };
const noteView = (n: NoteRow): ShopNoteView => ({ id: n.id, body: n.body, pinned: n.pinned, author: n.authorName, at: n.at.toISOString() });
type ExportRow = { id: string; status: string; size: number | null; rows: number | null; byName: string; createdAt: Date; expiresAt: Date };
const exportView = (e: ExportRow): ShopExportView => ({ id: e.id, status: e.status as ShopExportView["status"], size: e.size, rows: e.rows, by: e.byName, createdAt: e.createdAt.toISOString(), expiresAt: e.expiresAt.toISOString() });
type DeletionRow = { id: string; reason: string; byName: string; createdAt: Date; dueAt: Date; doneAt: Date | null };
const deletionView = (d: DeletionRow): ShopDeletionView => ({ id: d.id, reason: d.reason, by: d.byName, createdAt: d.createdAt.toISOString(), dueAt: d.dueAt.toISOString(), doneAt: d.doneAt?.toISOString() ?? null });
const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });

/** Super Admin, one shop: who works there, the team's own notes, and the end of its data. */
@Injectable()
export class ShopCareService {
  constructor(
    @Inject(PlatformDb) private readonly db: PlatformDb,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(SigninReset) private readonly signin: SigninReset,
    @Inject(PeopleMessages) private readonly people: PeopleMessages,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
    @Inject(FileStorage) private readonly files: FileStorage,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async care(tenantId: string): Promise<ShopCare> {
    const { roles } = await this.entitlements.load(tenantId);
    return this.db.run("shop_care.read", async (tx) => {
      const t = await this.shop(tx, tenantId);
      const members = await tx.tenantMember.findMany({ where: { tenantId }, include: { user: { select: { name: true, phone: true, email: true, avatarKey: true } } }, orderBy: [{ isOwner: "desc" }, { createdAt: "asc" }] });
      const branches = await tx.branch.findMany({ where: { tenantId, archivedAt: null }, orderBy: { createdAt: "asc" } });
      const notes = await tx.shopNote.findMany({ where: { shopId: tenantId, archivedAt: null }, orderBy: [{ pinned: "desc" }, { at: "desc" }], take: 200 });
      const exports = await tx.shopExport.findMany({ where: { shopId: tenantId, kind: "team" }, orderBy: { createdAt: "desc" }, take: 10 });
      const deletion = await tx.shopDeletion.findFirst({ where: { shopId: tenantId, cancelledAt: null }, orderBy: { createdAt: "desc" } });
      const messages = await tx.platformMessage.findMany({ where: { shopId: tenantId }, orderBy: { createdAt: "desc" }, take: 20 });
      const store = await tx.storeStatus.findUnique({ where: { tenantId }, select: { live: true } });
      return {
        people: members.map((m) => ({ memberId: m.id, name: m.user.name, avatar: mediaUrl(m.user.avatarKey), phone: m.user.phone, email: m.user.email, role: roleOf(roles, m.roleId)?.name ?? "No role", isOwner: m.isOwner, status: m.status, lastSeenAt: m.lastSeenAt?.toISOString() ?? null })),
        branches: branches.map((b) => ({ id: b.id, name: b.nameEn, kind: b.kind, district: b.district ?? "" })),
        notes: notes.map(noteView), exports: exports.map(exportView), deletion: deletion ? deletionView(deletion) : null, messages: messages.map(deliveryView),
        website: store?.live ? storeUrl(this.env, t.slug) : null,
      };
    });
  }

  // ── notes: only for the team ──────────────────────────────────────────────────────────
  addNote(tenantId: string, body: string): Promise<ShopNoteView> {
    this.assertStaff();
    return this.db.run("shop_care.note", async (tx) => {
      await this.shop(tx, tenantId);
      const row = await tx.shopNote.create({ data: { id: newId(), shopId: tenantId, body, authorId: this.me(), authorName: await this.myName(tx) } });
      await this.log(tx, tenantId, "tenant.note", "Added a note");
      return noteView(row);
    });
  }

  pinNote(tenantId: string, id: string, pinned: boolean): Promise<void> {
    this.assertStaff();
    return this.db.run("shop_care.note_pin", async (tx) => {
      const { count } = await tx.shopNote.updateMany({ where: { id, shopId: tenantId, archivedAt: null }, data: { pinned } });
      if (!count) throw new AppError("not_found", "Note not found.");
    });
  }

  /** Its writer, or an owner of the platform. */
  removeNote(tenantId: string, id: string): Promise<void> {
    this.assertStaff();
    return this.db.run("shop_care.note_remove", async (tx) => {
      const n = await tx.shopNote.findFirst({ where: { id, shopId: tenantId, archivedAt: null } });
      if (!n) throw new AppError("not_found", "Note not found.");
      if (n.authorId !== this.me() && !this.can("tenants.control")) throw new AppError("forbidden", "Only the person who wrote a note can remove it.");
      await tx.shopNote.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.log(tx, tenantId, "tenant.note_remove", "Removed a note");
    });
  }

  // ── people ────────────────────────────────────────────────────────────────────────────
  async resetSignin(tenantId: string, memberId: string, reason: string): Promise<void> {
    if (!this.can("support.access")) this.assert("tenants.control");
    const found = await this.db.run("shop_care.member", async (tx) => ({ t: await this.shop(tx, tenantId), m: await tx.tenantMember.findFirst({ where: { id: memberId, tenantId }, select: { userId: true } }) }));
    if (!found.m) throw new AppError("not_found", "This person doesn't work at the shop.");
    await this.signin.run({ userId: found.m.userId, tenantId, shop: found.t.nameEn, slug: found.t.slug, memberId, reason });
  }

  // ── a copy of the data ────────────────────────────────────────────────────────────────
  /** Only for a shop that can't make its own exports any more: a running shop's data is nobody else's business. */
  async startExport(tenantId: string, reason: string): Promise<ShopExportView> {
    this.assert("tenants.control");
    const row = await this.db.run("shop_care.export", async (tx) => {
      const t = await this.shop(tx, tenantId);
      if (t.status !== "closed" && t.status !== "suspended") throw new AppError("version_conflict", "A shop that is open exports its own data, in Reports. This is for suspended and closed shops.");
      if (t.erasedAt) throw new AppError("version_conflict", "The data of this shop was deleted.");
      const old = await tx.shopExport.findFirst({ where: { shopId: tenantId, kind: "team", status: "queued", createdAt: { gt: new Date(Date.now() - 3600_000) } } });
      if (old) throw new AppError("already_exists", "A copy is being made already.");
      const row = await tx.shopExport.create({ data: { id: newId(), shopId: tenantId, byName: await this.myName(tx), expiresAt: new Date(Date.now() + EXPORT_KEEP_MS) } });
      await this.log(tx, tenantId, "tenant.export", "Made a copy of all the shop's data", { reason });
      return row;
    });
    try {
      await this.queue.add("shop.export", { tenantId, id: row.id });
    } catch (err) {
      await this.db.run("shop_care.export_undo", (tx) => tx.shopExport.update({ where: { id: row.id }, data: { status: "failed", doneAt: new Date() } }));
      throw err;
    }
    return exportView(row);
  }

  async exportFile(tenantId: string, id: string): Promise<{ name: string; bytes: Buffer }> {
    this.assert("tenants.control");
    const found = await this.db.run("shop_care.export_file", async (tx) => {
      const e = await tx.shopExport.findFirst({ where: { id, shopId: tenantId, kind: "team", status: "done", expiresAt: { gt: new Date() } } });
      if (!e?.fileKey) throw new AppError("not_found", "This file is gone. Make a new copy.");
      await this.log(tx, tenantId, "tenant.export_download", "Downloaded the copy of the shop's data");
      return { key: e.fileKey, name: `${(await this.shop(tx, tenantId)).slug}-${e.createdAt.toISOString().slice(0, 10)}.zip` };
    });
    const bytes = await this.files.get(found.key);
    if (!bytes) throw new AppError("not_found", "This file is gone. Make a new copy.");
    return { name: found.name, bytes };
  }

  // ── the end ───────────────────────────────────────────────────────────────────────────
  /** Only closed shops, only after a copy was made, only with the address typed by hand, and only after thirty days. */
  async planDeletion(tenantId: string, input: DeletionInput): Promise<ShopDeletionView> {
    this.assert("tenants.control");
    const { row, message } = await this.db.run("shop_care.deletion", async (tx) => {
      const t = await this.shop(tx, tenantId);
      if (t.erasedAt) throw new AppError("version_conflict", "The data of this shop was already deleted.");
      if (t.status !== "closed") throw new AppError("version_conflict", "Only a closed shop can be deleted.");
      if (input.confirm !== t.slug) throw new AppError("validation_failed", `Type the shop's address, ${t.slug}, to confirm.`, [{ path: "confirm", message: "differs" }]);
      if (!(await tx.shopExport.count({ where: { shopId: tenantId, kind: "team", status: "done" } }))) throw new AppError("version_conflict", "Make a copy of the shop's data first.", { reason: "export_first" });
      if (await tx.shopDeletion.count({ where: { shopId: tenantId, cancelledAt: null, doneAt: null } })) throw new AppError("already_exists", "The deletion of this shop is already planned.");
      const dueAt = new Date(Date.now() + DELETION_WAIT_DAYS * 24 * 3600_000);
      const row = await tx.shopDeletion.create({ data: { id: newId(), shopId: tenantId, reason: input.reason, byName: await this.myName(tx), dueAt } });
      await this.log(tx, tenantId, "tenant.delete_plan", `Planned the deletion of all data for ${day(dueAt)}`, { reason: input.reason });
      const owner = await tx.tenantMember.findFirst({ where: { tenantId, isOwner: true }, select: { userId: true } });
      const message = owner ? await this.people.write(tx, { userId: owner.userId, template: "deletion_planned", vars: { owner: t.ownerName ?? "", shop: t.nameEn, date: day(dueAt) }, shopId: tenantId }) : null;
      return { row, message };
    });
    if (message) this.people.soon(message);
    return deletionView(row);
  }

  cancelDeletion(tenantId: string): Promise<void> {
    this.assert("tenants.control");
    return this.db.run("shop_care.deletion_cancel", async (tx) => {
      const { count } = await tx.shopDeletion.updateMany({ where: { shopId: tenantId, cancelledAt: null, doneAt: null }, data: { cancelledAt: new Date() } });
      if (!count) throw new AppError("version_conflict", "No deletion of this shop is planned.");
      await this.log(tx, tenantId, "tenant.delete_cancel", "Cancelled the planned deletion");
    });
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private async shop(tx: Tx, id: string) {
    const t = await tx.tenant.findUnique({ where: { id } });
    if (!t) throw new AppError("not_found", "Shop not found.");
    return t;
  }

  private async myName(tx: Tx): Promise<string> {
    const u = await tx.platformUser.findUnique({ where: { id: this.me() }, select: { name: true, role: true } });
    return u ? `${u.name} (${ROLE_LABEL[u.role] ?? u.role})` : `${brandShort()} staff`;
  }

  private me(): string {
    const id = this.cls.get("userId");
    if (!id) throw new AppError("unauthenticated", "Please sign in.");
    return id;
  }

  private can = (perm: PlatformPermission): boolean => platformRoleCan(this.cls.get("platformRole") ?? "", perm);
  private assert(perm: PlatformPermission): void {
    if (!this.can(perm)) throw new AppError("forbidden", "Your role can't do this.");
  }
  /** Everybody who works with shops writes notes; a viewer only reads. */
  private assertStaff(): void {
    if ((this.cls.get("platformRole") ?? "viewer") === "viewer") throw new AppError("forbidden", "Your role can't do this.");
  }

  private log(tx: Tx, tenantId: string, action: string, summary: string, extra?: Record<string, unknown>): Promise<void> {
    return audit(tx, { tenantId, actorKind: "platform", actorId: this.me(), action, target: `tenant:${tenantId}`, details: { summary, ...extra } as JsonInput, requestId: this.cls.getId() });
  }
}
