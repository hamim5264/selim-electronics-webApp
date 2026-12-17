import { Inject, Injectable } from "@nestjs/common";
import { verifySecret } from "../../common/crypto/passwords.js";
import { AuthDb } from "../../db/auth-db.js";
import type { Tx } from "../../db/tenant-db.js";
import { mediaUrl } from "../../storage/media-url.js";

export type Person = { id: string; name: string; phone: string; email: string | null; /** public address of their photo */ avatar: string | null };
const COLUMNS = { id: true, name: true, phone: true, email: true, avatarKey: true } as const;
const person = ({ avatarKey, ...u }: { id: string; name: string; phone: string; email: string | null; avatarKey: string | null }): Person => ({ ...u, avatar: mediaUrl(avatarKey) });

/** Accounts of people who work at a shop. They aren't shop data, so shop transactions can't read them. */
@Injectable()
export class People {
  constructor(@Inject(AuthDb) private readonly authDb: AuthDb) {}

  /** With phone and email: only for people who may manage or see the staff list, and for the notices sent to them. */
  async find(userIds: string[]): Promise<Map<string, Person>> {
    if (!userIds.length) return new Map();
    const users = await this.authDb.run((tx) => tx.user.findMany({ where: { id: { in: userIds } }, select: COLUMNS }));
    return new Map(users.map((u) => [u.id, person(u)]));
  }

  async names(userIds: string[]): Promise<Map<string, string>> {
    return new Map([...(await this.find(userIds))].map(([id, p]) => [id, p.name]));
  }

  /** Photos of people of shops and of the platform's own team. */
  photos(ids: string[]): Promise<Map<string, string>> {
    return ids.length ? this.authDb.run((tx) => readPhotos(tx, ids)) : Promise.resolve(new Map());
  }

  /** The password this person signs in with, asked again before something that can't be taken back. */
  async passwordIs(userId: string, password: string): Promise<boolean> {
    const u = await this.authDb.run((tx) => tx.user.findUnique({ where: { id: userId }, select: { passwordHash: true } }));
    return !!u?.passwordHash && verifySecret(password, u.passwordHash);
  }

  async byPhone(phone: string): Promise<Person | null> {
    const u = await this.authDb.run((tx) => tx.user.findUnique({ where: { phone }, select: COLUMNS }));
    return u && person(u);
  }
}

/** The person works (or worked) at this shop. Runs in the shop's own transaction. */
export const isMember = async (tx: Tx, userId: string): Promise<boolean> => (await tx.tenantMember.count({ where: { userId } })) > 0;

/** In a scope that may read accounts (sign-in, platform). */
export async function readPhotos(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  const q = { where: { id: { in: [...new Set(ids)] }, avatarKey: { not: null } }, select: { id: true, avatarKey: true } };
  return new Map([...(await tx.user.findMany(q)), ...(await tx.platformUser.findMany(q))].map((u) => [u.id, mediaUrl(u.avatarKey)!]));
}
