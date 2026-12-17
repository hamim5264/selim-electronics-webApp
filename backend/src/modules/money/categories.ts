import { newId } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";

/** The category an expense that writes itself belongs to. The shop may have renamed it, so the icon tells; a shop without any gets it back. */
export async function categoryFor(tx: Tx, tenantId: string, c: { icon: string; nameEn: string; nameBn: string }): Promise<string> {
  const all = await tx.expenseCategory.findMany({ where: { archivedAt: null }, orderBy: { id: "asc" } });
  const found = all.find((x) => x.icon === c.icon) ?? all.find((x) => x.icon === "tag") ?? all[0];
  return found?.id ?? (await tx.expenseCategory.create({ data: { id: newId(), tenantId, ...c } })).id;
}
