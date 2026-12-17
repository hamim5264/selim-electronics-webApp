import { Inject, Injectable } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { PeopleMessages } from "../outbox/people-messages.js";
import { revokeAllFor } from "./sessions.js";

/**
 * DevEngine ends every sign-in of a shop's person, e.g. after a lost phone. The old password stops working and no new
 * one is handed out: the person chooses it with "Forgot password?", which proves the phone number.
 */
@Injectable()
export class SigninReset {
  constructor(@Inject(AuthDb) private readonly db: AuthDb, @Inject(PeopleMessages) private readonly people: PeopleMessages, @Inject(ClsService) private readonly cls: ClsService<RequestContext>) {}

  async run(p: { userId: string; tenantId: string; shop: string; slug: string; memberId: string; reason: string }): Promise<void> {
    const message = await this.db.run(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: p.userId }, select: { name: true } });
      if (!user) throw new AppError("not_found", "This person's account is gone.");
      await tx.user.update({ where: { id: p.userId }, data: { passwordHash: "!" } }); // no valid hash: no password fits
      await revokeAllFor(tx, "shop", p.userId);
      await audit(tx, {
        tenantId: p.tenantId, actorKind: "platform", actorId: this.cls.get("userId") ?? null, action: "tenant.signin_reset", target: `member:${p.memberId}`,
        details: { summary: "Reset a person's sign-in: they choose a new password", reason: p.reason }, requestId: this.cls.getId(),
      });
      return this.people.write(tx, { userId: p.userId, template: "signin_reset", vars: { owner: user.name, shop: p.shop }, link: `/${p.slug}/login`, shopId: p.tenantId });
    });
    this.people.soon(message);
  }
}
