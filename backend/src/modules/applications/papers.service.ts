import { Inject, Injectable } from "@nestjs/common";
import type { ApplicationView, DocInput } from "@devengine/contracts/applications";
import type { FileUpload } from "@devengine/contracts/files";
import { DOC_LABEL, type DocKind } from "@devengine/contracts/settings";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import sharp from "sharp";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings } from "../../db/settings.js";
import type { Tx } from "../../db/tenant-db.js";
import { FileStorage, UPLOAD_TTL_SEC } from "../../storage/storage.js";
import { applicationView, findApplication } from "./application-view.js";

const MAX_PIXELS = 50_000_000;
/** Big enough to read every line of a licence. */
const MAX_SIDE = 2400;
/** Papers of somebody who was turned down aren't kept longer than it takes to apply again or complain. */
const KEEP_REJECTED_MS = 90 * 24 * 3600_000;
export const papersFolder = (applicationId: string) => `applications/${applicationId}`;

/**
 * Trade licences, NIDs and other papers of applicants. Never public: the applicant only sends them, and only people
 * who decide applications can open one, which is written down. Photos are made new, so nothing hides in them.
 */
@Injectable()
export class PapersService {
  constructor(
    @Inject(AuthDb) private readonly authDb: AuthDb,
    @Inject(PlatformDb) private readonly platformDb: PlatformDb,
    @Inject(FileStorage) private readonly storage: FileStorage,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  // ── the applicant ───────────────────────────────────────────────────────────────────
  async create(applicationId: string, input: DocInput): Promise<FileUpload> {
    await this.limiter.hit(`papers:${this.me()}`, 60, 3600);
    const id = newId(), key = `${papersFolder(applicationId)}/${id}.new`;
    const stale = await this.authDb.run(async (tx) => {
      await this.mine(tx, applicationId);
      if ((await readSettings(tx)).signup.docs[input.kind] === "off") throw new AppError("validation_failed", "This paper isn't needed.", [{ path: "kind", message: "off" }]);
      // An upload that was started and left is replaced by the next one of its kind.
      const old = await tx.applicationFile.findMany({ where: { applicationId, kind: input.kind, status: "pending" } });
      await tx.applicationFile.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
      await tx.applicationFile.create({ data: { id, applicationId, kind: input.kind, key, mime: input.mime, size: input.size } });
      return old;
    });
    for (const s of stale) await this.storage.remove(s.key);
    return { id, uploadUrl: await this.storage.uploadUrl({ fileId: id, key, mime: input.mime, size: input.size }), expiresAt: new Date(Date.now() + UPLOAD_TTL_SEC * 1000).toISOString() };
  }

  async complete(applicationId: string, id: string): Promise<ApplicationView> {
    const row = await this.authDb.run(async (tx) => {
      await this.mine(tx, applicationId);
      return this.file(tx, applicationId, id);
    });
    if (row.status === "ready") return this.view(applicationId);
    const sent = await this.storage.get(row.key);
    if (!sent) throw new AppError("validation_failed", "The file hasn't arrived yet. Upload it again.");
    const made = await this.clean(row.mime, sent).catch(() => null);
    if (!made) {
      await this.authDb.run((tx) => tx.applicationFile.deleteMany({ where: { id } }));
      await this.storage.remove(row.key);
      throw new AppError("validation_failed", "We can't read this file. Use a JPG, PNG or WebP photo, or a PDF.", [{ path: "file", message: "unreadable" }]);
    }
    // Another name than the upload had: its signed address can't change what a reviewer looks at.
    const key = `${papersFolder(applicationId)}/${id}`;
    await this.storage.put(key, made.bytes, made.mime);
    const old = await this.authDb.run(async (tx) => {
      await this.mine(tx, applicationId);
      const before = await tx.applicationFile.findMany({ where: { applicationId, kind: row.kind, status: "ready" } });
      await tx.applicationFile.deleteMany({ where: { id: { in: before.map((b) => b.id) } } });
      await tx.applicationFile.update({ where: { id }, data: { status: "ready", key, mime: made.mime, size: made.bytes.length, createdAt: new Date() } });
      return before;
    });
    for (const k of [row.key, ...old.map((o) => o.key)]) await this.storage.remove(k);
    return this.view(applicationId);
  }

  async remove(applicationId: string, id: string): Promise<ApplicationView> {
    const row = await this.authDb.run(async (tx) => {
      await this.mine(tx, applicationId);
      const f = await this.file(tx, applicationId, id);
      await tx.applicationFile.deleteMany({ where: { id } });
      return f;
    });
    await this.storage.remove(row.key);
    return this.view(applicationId);
  }

  // ── the reviewer ────────────────────────────────────────────────────────────────────
  async open(applicationId: string, id: string): Promise<{ name: string; mime: string; bytes: Buffer }> {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", "applications.decide")) throw new AppError("forbidden", "Your role can't open applicants' papers.");
    const row = await this.platformDb.run("applications.paper", async (tx) => {
      const f = await this.file(tx, applicationId, id);
      await audit(tx, { actorKind: "platform", actorId: this.me(), action: "application.paper_open", target: `application:${applicationId}`, details: { summary: `Opened: ${DOC_LABEL[f.kind as DocKind]}`, kind: f.kind }, requestId: this.cls.getId() });
      return f;
    });
    const bytes = row.status === "ready" ? await this.storage.get(row.key) : null;
    if (!bytes) throw new AppError("not_found", "This file is gone.");
    return { name: `${row.kind}.${row.mime === "application/pdf" ? "pdf" : "jpg"}`, mime: row.mime, bytes };
  }

  /** Daily: papers of applications that were turned down long ago, and uploads nobody finished. */
  async sweep(now = new Date()): Promise<number> {
    const gone = await this.platformDb.run("applications.papers_sweep", async (tx) => {
      const rows = await tx.applicationFile.findMany({
        where: { OR: [{ status: "pending", createdAt: { lt: new Date(now.getTime() - 24 * 3600_000) } }, { application: { status: "rejected", decidedAt: { lt: new Date(now.getTime() - KEEP_REJECTED_MS) } } }] }, take: 1000,
      });
      await tx.applicationFile.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      return rows;
    });
    for (const g of gone) await this.storage.remove(g.key);
    return gone.length;
  }

  // ── helpers ─────────────────────────────────────────────────────────────────────────
  private async clean(mime: string, bytes: Buffer): Promise<{ mime: string; bytes: Buffer }> {
    if (mime === "application/pdf") {
      if (!bytes.subarray(0, 1024).includes("%PDF-")) throw new Error("not a PDF");
      return { mime, bytes };
    }
    return { mime: "image/jpeg", bytes: await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 85 }).toBuffer() };
  }

  /** The signed-in person's own application, while it isn't decided. */
  private async mine(tx: Tx, id: string): Promise<void> {
    const a = await tx.shopApplication.findFirst({ where: { id, userId: this.me() }, select: { status: true } });
    if (!a) throw new AppError("not_found", "Application not found.");
    if (a.status !== "pending" && a.status !== "docs_requested") throw new AppError("version_conflict", "This application was already decided.");
  }

  private async file(tx: Tx, applicationId: string, id: string) {
    const f = await tx.applicationFile.findFirst({ where: { id, applicationId } });
    if (!f) throw new AppError("not_found", "File not found.");
    return f;
  }

  private async view(applicationId: string): Promise<ApplicationView> {
    return applicationView((await this.authDb.run((tx) => findApplication(tx, applicationId)))!);
  }

  private me(): string {
    const id = this.cls.get("userId");
    if (!id) throw new AppError("unauthenticated", "Please sign in.");
    return id;
  }
}
