import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Global, Inject, Injectable, Module } from "@nestjs/common";
import { SignJWT, jwtVerify } from "jose";
import { newId } from "../common/ids.js";
import { ENV, type Env } from "../config/env.js";
import { useMediaUrls } from "./media-url.js";

export type UploadClaim = { /** whose file it is, when it is a shop's */ tenantId?: string; fileId: string; key: string; mime: string; size: number };
export const UPLOAD_TTL_SEC = 10 * 60;

/**
 * Where file bytes live. On this machine: a folder (LocalStorage). At deployment an R2 version
 * takes its place: uploadUrl() returns a presigned R2 address, publicUrl() the CDN address, and
 * nothing that uses this class changes.
 */
export abstract class FileStorage {
  /** A short-lived address the browser PUTs this exact file to. */
  abstract uploadUrl(claim: UploadClaim): Promise<string>;
  /** The address anyone can load a processed image from. */
  abstract publicUrl(key: string): string;
  abstract put(key: string, bytes: Buffer, mime: string): Promise<void>;
  abstract get(key: string): Promise<Buffer | null>;
  abstract remove(key: string): Promise<void>;
  /** Everything under a folder, e.g. all files of a deleted shop. */
  abstract removeAll(folder: string): Promise<void>;
}

const ISSUER = "devengine";
const AUDIENCE = "upload";

@Injectable()
export class LocalStorage extends FileStorage {
  private readonly root: string;
  private readonly secret: Uint8Array;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.root = resolve(env.FILES_DIR);
    useMediaUrls((key) => this.publicUrl(key));
    this.secret = new TextEncoder().encode(env.JWT_SECRET);
  }

  async uploadUrl(claim: UploadClaim): Promise<string> {
    const token = await new SignJWT({ ...claim }).setProtectedHeader({ alg: "HS256" }).setIssuer(ISSUER).setAudience(AUDIENCE)
      .setExpirationTime(Math.floor(Date.now() / 1000) + UPLOAD_TTL_SEC).sign(this.secret);
    return `/api/v1/uploads/${token}`;
  }

  /** The claim inside an upload address, or null when it's forged or too old. */
  async readUpload(token: string): Promise<UploadClaim | null> {
    try {
      return (await jwtVerify(token, this.secret, { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] })).payload as unknown as UploadClaim;
    } catch {
      return null;
    }
  }

  publicUrl(key: string): string {
    return `/api/v1/media/${key}`;
  }

  /** Written to a temporary name first, so a reader never sees half a file. */
  async put(key: string, bytes: Buffer): Promise<void> {
    const path = this.path(key);
    const tmp = `${path}.${newId()}.tmp`;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(tmp, bytes);
    await rename(tmp, path);
  }

  async get(key: string): Promise<Buffer | null> {
    return readFile(this.path(key)).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? null : Promise.reject(e)));
  }

  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }

  async removeAll(folder: string): Promise<void> {
    await rm(this.path(folder), { force: true, recursive: true });
  }

  /** Keys are made by the server; this still refuses any that would leave the folder. */
  private path(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error("bad storage key");
    return p;
  }
}

@Global()
@Module({ providers: [LocalStorage, { provide: FileStorage, useExisting: LocalStorage }], exports: [LocalStorage, FileStorage] })
export class StorageModule {}
