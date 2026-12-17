import { DEFAULT_ZONES } from "@devengine/core/delivery";
import { newId } from "../common/ids.js";
import type { Tx } from "./tenant-db.js";

/** Units every shop starts with. The owner can change them; products need at least one. */
const UNITS = [
  { name: "pcs", nameBn: "পিস", base: true, decimals: 0 },
  { name: "kg", nameBn: "কেজি", base: false, decimals: 3 },
  { name: "litre", nameBn: "লিটার", base: false, decimals: 3 },
  { name: "metre", nameBn: "মিটার", base: false, decimals: 3 },
  { name: "box", nameBn: "বক্স", base: false, decimals: 0 },
  { name: "dozen", nameBn: "ডজন", base: false, decimals: 0 },
];

/** What most shops spend on. They can rename these and add their own. */
const EXPENSE_CATEGORIES = [
  ["Rent", "ভাড়া", "store"], ["Salaries", "বেতন", "employees"], ["Electricity", "বিদ্যুৎ", "zap"], ["Internet & phone", "ইন্টারনেট ও ফোন", "globe"], ["Transport & delivery", "পরিবহন", "truck"],
  ["Shop supplies", "দোকানের সরঞ্জাম", "package"], ["Tea & snacks", "চা-নাস্তা", "star"], ["Repairs", "মেরামত", "settings"], ["Marketing", "মার্কেটিং", "sparkle"], ["Other", "অন্যান্য", "tag"],
];

/**
 * Rows a newly approved shop needs before anyone opens it. Runs inside the approval transaction:
 * shop tables accept rows only for the tenant that is set, so it's set to the new shop here.
 */
export async function setUpShop(tx: Tx, tenantId: string): Promise<void> {
  await tx.$queryRaw`select set_config('app.tenant_id', ${tenantId}, true)`;
  const units = UNITS.map((u) => ({ id: newId(), tenantId, ...u }));
  await tx.unit.createMany({ data: units });
  const id = (name: string) => units.find((u) => u.name === name)!.id;
  await tx.unitConversion.create({ data: { tenantId, unitId: id("dozen"), toUnitId: id("pcs"), factor: 12 } });
  const branch = await tx.branch.findFirstOrThrow({ where: { tenantId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  await tx.register.create({ data: { id: newId(), tenantId, branchId: branch.id, no: 1, name: "Counter 1" } });
  await tx.expenseCategory.createMany({ data: EXPENSE_CATEGORIES.map(([nameEn, nameBn, icon]) => ({ id: newId(), tenantId, nameEn, nameBn, icon })) });
  await tx.deliveryZone.createMany({
    data: DEFAULT_ZONES.map((z) => ({ ...z, id: newId(), tenantId, upazilas: z.upazilas ?? [], baseCharge: BigInt(z.baseCharge), perExtraKg: BigInt(z.perExtraKg), freeAbove: null })),
  });
  await tx.$queryRaw`select set_config('app.tenant_id', '', true)`;
}
