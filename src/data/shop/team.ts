// Staff, roles and permissions (docs/phase-G §5.1). One check everywhere:
// roleAllows(key) && entitlement allows featureFor(key) && the lifecycle allows writes  →  useCan(key).
import type { FeatureKey } from "../../entitlements/catalogue";
import { audit, fail, uid, type Ctx } from "./base";
import type { Member, Permission, Role, ShopDb } from "./types";

// ── permission catalogue ─────────────────────────────────────────────────────────
export type PermAction = "view" | "create" | "edit" | "delete";
export type PermModule = { key: string; en: string; bn: string; actions: PermAction[]; special?: { key: Permission; en: string; bn: string }[] };

export const PERM_MODULES: PermModule[] = [
  { key: "pos", en: "Point of sale", bn: "পয়েন্ট অব সেল", actions: ["view", "create"], special: [
    { key: "sales.discount.above_limit", en: "Discount above the role's limit", bn: "সীমার বেশি ছাড়" },
    { key: "sales.price.below_min", en: "Sell below the minimum price", bn: "সর্বনিম্ন দামের নিচে বিক্রি" },
  ] },
  { key: "sales", en: "Sales and invoices", bn: "বিক্রি ও চালান", actions: ["view"], special: [
    { key: "sales.view_all", en: "See every cashier's sales", bn: "সব ক্যাশিয়ারের বিক্রি দেখা" },
    { key: "sales.void", en: "Void a sale", bn: "বিক্রি বাতিল" },
    { key: "sales.return.after_window", en: "Return after the return window", bn: "সময়সীমার পরে ফেরত" },
  ] },
  { key: "products", en: "Products", bn: "পণ্য", actions: ["view", "create", "edit", "delete"] },
  { key: "stock", en: "Stock", bn: "স্টক", actions: ["view", "edit"], special: [
    { key: "stock.adjust", en: "Adjust stock", bn: "স্টক সমন্বয়" },
    { key: "stock.count.approve", en: "Approve stock counts", bn: "স্টক গণনা অনুমোদন" },
  ] },
  { key: "purchases", en: "Purchases", bn: "ক্রয়", actions: ["view", "create", "edit"], special: [
    { key: "purchases.approve", en: "Approve purchases", bn: "ক্রয় অনুমোদন" },
  ] },
  { key: "customers", en: "Customers", bn: "গ্রাহক", actions: ["view", "create", "edit", "delete"] },
  { key: "khata", en: "Khata", bn: "খাতা", actions: ["view"], special: [
    { key: "khata.write", en: "Write khata entries", bn: "খাতায় লেখা" },
    { key: "khata.reverse", en: "Reverse khata entries", bn: "খাতার এন্ট্রি উল্টানো" },
  ] },
  { key: "suppliers", en: "Suppliers", bn: "সাপ্লায়ার", actions: ["view", "create", "edit"] },
  { key: "orders", en: "Online orders", bn: "অনলাইন অর্ডার", actions: ["view", "create", "edit"], special: [
    { key: "orders.ship", en: "Book couriers", bn: "কুরিয়ার বুক" },
  ] },
  { key: "store", en: "Online store", bn: "অনলাইন স্টোর", actions: ["view", "edit"] },
  { key: "promotions", en: "Promotions", bn: "প্রমোশন", actions: ["view", "create", "edit"] },
  { key: "cash", en: "Cash and registers", bn: "ক্যাশ ও কাউন্টার", actions: ["view"], special: [
    { key: "cash.open_close", en: "Open and close the register", bn: "কাউন্টার খোলা ও বন্ধ" },
    { key: "cash.view_expected", en: "See expected cash (else a blind close)", bn: "প্রত্যাশিত ক্যাশ দেখা" },
  ] },
  { key: "expenses", en: "Expenses", bn: "খরচ", actions: ["view", "create", "edit"] },
  { key: "reports", en: "Reports", bn: "রিপোর্ট", actions: ["view"], special: [
    { key: "reports.profit.view", en: "See profit and cost", bn: "লাভ ও খরচ দেখা" },
    { key: "export.data", en: "Export data", bn: "ডেটা এক্সপোর্ট" },
  ] },
  { key: "settings", en: "Settings", bn: "সেটিংস", actions: ["view"], special: [
    { key: "settings.manage", en: "Change settings", bn: "সেটিংস বদলানো" },
  ] },
  { key: "staff", en: "Staff", bn: "স্টাফ", actions: ["view"], special: [
    { key: "staff.manage", en: "Manage staff and roles", bn: "স্টাফ ও রোল পরিচালনা" },
  ] },
  { key: "hr", en: "Attendance, leave and payroll", bn: "হাজিরা, ছুটি ও বেতন", actions: ["view"], special: [
    { key: "hr.attendance.manage", en: "Edit attendance and work rules", bn: "হাজিরা ও কাজের নিয়ম সম্পাদনা" },
    { key: "hr.leave.approve", en: "Approve leave", bn: "ছুটি অনুমোদন" },
    { key: "hr.payroll.manage", en: "Salaries, advances and payroll", bn: "বেতন, অগ্রিম ও পেরোল" },
  ] },
  { key: "billing", en: "Plan and billing", bn: "প্ল্যান ও বিল", actions: ["view"], special: [
    { key: "billing.manage", en: "Change the plan and pay", bn: "প্ল্যান বদল ও পেমেন্ট" },
  ] },
];

export const ALL_PERMISSIONS: Permission[] = PERM_MODULES.flatMap(m => [...m.actions.map(a => `${m.key}.${a}`), ...(m.special ?? []).map(s => s.key)]);

/** Permissions that only make sense with a feature: the entitlement half of useCan. */
export const PERMISSION_FEATURE: Partial<Record<string, FeatureKey>> = {
  pos: "pos.core", sales: "pos.core", khata: "khata.core", orders: "orders.inbox", "orders.ship": "delivery.manual", store: "storefront.basic",
  promotions: "promo.discount_rules", cash: "pos.register_sessions", expenses: "expenses.core", reports: "reports.basic",
  purchases: "purchases.orders", "sales.void": "pos.core", "export.data": "reports.basic",
  hr: "hr.attendance", "hr.leave.approve": "hr.leave", "hr.payroll.manage": "hr.payroll",
};
export const featureFor = (key: Permission): FeatureKey | undefined => PERMISSION_FEATURE[key] ?? PERMISSION_FEATURE[key.split(".")[0]];

const all = (module: string) => (PERM_MODULES.find(m => m.key === module)?.actions ?? []).map(a => `${module}.${a}`);

/** System roles (read-only; duplicate one to customise). Ids are stable across shops. */
export function systemRoles(): Role[] {
  const everything = ALL_PERMISSIONS;
  return [
    { id: "role_owner", name: "Owner", nameBn: "মালিক", system: true, permissions: everything, discountLimitPct: 100 },
    { id: "role_manager", name: "Manager", nameBn: "ম্যানেজার", system: true, permissions: everything.filter(p => p !== "billing.manage" && p !== "staff.manage" && p !== "hr.payroll.manage"), discountLimitPct: 30 },
    { id: "role_cashier", name: "Cashier", nameBn: "ক্যাশিয়ার", system: true, discountLimitPct: 5, permissions: [
      ...all("pos"), "sales.view", "customers.view", "customers.create", "khata.view", "khata.write", "cash.view", "cash.open_close", "products.view", "stock.view", "orders.view",
    ] },
    { id: "role_inventory", name: "Inventory", nameBn: "ইনভেন্টরি", system: true, discountLimitPct: 0, permissions: [
      ...all("products"), ...all("stock"), "stock.adjust", "stock.count.approve", ...all("purchases"), "suppliers.view",
    ] },
    { id: "role_accountant", name: "Accountant", nameBn: "হিসাবরক্ষক", system: true, discountLimitPct: 0, permissions: [
      "reports.view", "reports.profit.view", "export.data", ...all("expenses"), ...all("suppliers"), "khata.view", "customers.view", "sales.view", "sales.view_all", "cash.view", "cash.view_expected", "products.view", "stock.view", "purchases.view", "staff.view", "hr.view", "hr.payroll.manage",
    ] },
    { id: "role_delivery", name: "Delivery", nameBn: "ডেলিভারি", system: true, discountLimitPct: 0, permissions: [...all("orders"), "orders.ship", "customers.view", "products.view"] },
  ];
}

export const roleOf = (db: Pick<ShopDb, "roles">, m: Pick<Member, "roleId"> | undefined) => (m ? db.roles.find(r => r.id === m.roleId) : undefined);
export const roleAllows = (role: Role | undefined, key: Permission) => !!role && role.permissions.includes(key);
export const memberAllows = (db: Pick<ShopDb, "roles">, m: Member | undefined, key: Permission) => !!m && m.status === "active" && (m.owner || roleAllows(roleOf(db, m), key));
/** Branches a member may pick (empty list = all). */
export const memberBranches = (m: Member | undefined, all: string[]) => (!m || m.owner || m.branchIds.length === 0 ? all : all.filter(b => m.branchIds.includes(b)));
export const memberName = (db: Pick<ShopDb, "members">, id: string) => db.members.find(m => m.id === id)?.name ?? (id === "online" ? "Online store" : id);

// ── members ──────────────────────────────────────────────────────────────────────
const PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;
export const normPhone = (p: string) => { const d = p.replace(/[^\d+]/g, ""); return PHONE.test(d) ? `+880${d.replace(/^\+?88/, "").slice(1)}` : null; };

export type InviteInput = { name: string; phone: string; email?: string; roleId: string; branchIds: string[] };
export function inviteMemberTx(db: ShopDb, input: InviteInput, ctx: Ctx, opts: { maxStaff: number }): ShopDb {
  const name = input.name.trim();
  if (!name) fail("invalid", "Enter the person's name");
  const phone = normPhone(input.phone);
  if (!phone) fail("invalid", "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)");
  if (input.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email.trim())) fail("invalid", "Check the email address");
  if (db.members.some(m => m.phone === phone && m.status !== "deactivated")) fail("duplicate", "Someone with this phone number is already on your team");
  if (!db.roles.some(r => r.id === input.roleId)) fail("invalid", "Choose a role");
  if (input.roleId === "role_owner") fail("invalid", "A shop has one owner. Transfer ownership through support.");
  const seats = db.members.filter(m => m.status !== "deactivated").length;
  if (opts.maxStaff >= 0 && seats + 1 > opts.maxStaff) fail("limit_reached", `Your plan allows ${opts.maxStaff} staff. Upgrade or deactivate someone first.`);
  const m: Member = {
    id: uid("mem"), name, phone: phone!, email: input.email?.trim() || undefined, roleId: input.roleId, branchIds: input.branchIds,
    status: "invited", pin: "", createdAt: ctx.now.toISOString(), invitedBy: ctx.by, lastActiveAt: null,
  };
  const d = { ...db, members: [...db.members, m] };
  audit(d, ctx, "staff.invite", name, { detail: `${phone} · ${roleOf(db, m)?.name ?? m.roleId}` });
  return d;
}

export type MemberPatch = Partial<Pick<Member, "name" | "email" | "roleId" | "branchIds">>;
export function updateMemberTx(db: ShopDb, id: string, patch: MemberPatch, ctx: Ctx): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Staff member not found");
  if (m.owner && patch.roleId && patch.roleId !== m.roleId) fail("invalid", "The owner's role can't change");
  if (patch.roleId === "role_owner" && !m.owner) fail("invalid", "A shop has one owner");
  if (patch.roleId && !db.roles.some(r => r.id === patch.roleId)) fail("invalid", "Choose a role");
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, ...patch, name: (patch.name ?? x.name).trim() || x.name } : x)) };
  const changes = [patch.roleId && patch.roleId !== m.roleId ? `role → ${roleOf(db, { roleId: patch.roleId })?.name}` : "", patch.branchIds ? `branches → ${patch.branchIds.length || "all"}` : ""].filter(Boolean).join(", ");
  audit(d, ctx, "staff.update", m.name, { detail: changes || undefined });
  return d;
}

export function setMemberStatusTx(db: ShopDb, id: string, status: "active" | "deactivated", ctx: Ctx, opts: { maxStaff: number }): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Staff member not found");
  if (m.owner) fail("invalid", "The owner can't be deactivated");
  if (status === "active" && m.status === "deactivated") {
    const seats = db.members.filter(x => x.status !== "deactivated").length;
    if (opts.maxStaff >= 0 && seats + 1 > opts.maxStaff) fail("limit_reached", `Your plan allows ${opts.maxStaff} staff.`);
  }
  const next: Member["status"] = status === "active" && !m.pin ? "invited" : status;
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, status: next } : x)) };
  audit(d, ctx, status === "active" ? "staff.reactivate" : "staff.deactivate", m.name);
  return d;
}

/** Demo stand-in for the invite link: the person opens it, sets a 4–6 digit PIN and becomes active. */
export function acceptInviteTx(db: ShopDb, id: string, pin: string, ctx: Ctx): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Invite not found");
  if (m.status !== "invited") fail("state", "This invite was already used");
  checkPin(db, pin, id);
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, status: "active" as const, pin, lastActiveAt: ctx.now.toISOString() } : x)) };
  audit(d, { ...ctx, by: m.name }, "staff.joined", m.name);
  return d;
}

function checkPin(db: ShopDb, pin: string, selfId: string) {
  if (!/^\d{4,6}$/.test(pin)) fail("invalid", "The PIN must be 4 to 6 digits");
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) fail("invalid", "Pick a PIN that's harder to guess");
  if (db.members.some(m => m.id !== selfId && m.status === "active" && m.pin === pin)) fail("duplicate", "Another staff member uses this PIN: choose a different one");
}

export function setPinTx(db: ShopDb, id: string, pin: string, ctx: Ctx): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Staff member not found");
  checkPin(db, pin, id);
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, pin } : x)) };
  audit(d, ctx, "staff.pin_reset", m.name);
  return d;
}

// ── roles ────────────────────────────────────────────────────────────────────────
export function saveRoleTx(db: ShopDb, role: Omit<Role, "system" | "id"> & { id?: string }, ctx: Ctx): { db: ShopDb; id: string } {
  const name = role.name.trim();
  if (!name) fail("invalid", "Name the role");
  const existing = role.id ? db.roles.find(r => r.id === role.id) : undefined;
  if (existing?.system) fail("invalid", "System roles can't be edited. Duplicate it instead.");
  if (db.roles.some(r => r.id !== role.id && r.name.trim().toLowerCase() === name.toLowerCase())) fail("duplicate", "A role with this name exists");
  if (role.discountLimitPct < 0 || role.discountLimitPct > 100) fail("invalid", "Discount limit must be 0 to 100%");
  const permissions = [...new Set(role.permissions.filter(p => ALL_PERMISSIONS.includes(p)))];
  const id = existing?.id ?? uid("role");
  const row: Role = { id, name, nameBn: role.nameBn.trim() || name, system: false, permissions, discountLimitPct: role.discountLimitPct };
  const d = { ...db, roles: existing ? db.roles.map(r => (r.id === id ? row : r)) : [...db.roles, row] };
  audit(d, ctx, existing ? "role.update" : "role.create", name, { detail: `${permissions.length} permissions` });
  return { db: d, id };
}

export function deleteRoleTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const r = db.roles.find(x => x.id === id) ?? fail("not_found", "Role not found");
  if (r.system) fail("invalid", "System roles can't be deleted");
  const n = db.members.filter(m => m.roleId === id && m.status !== "deactivated").length;
  if (n) fail("state", `${n} staff ${n === 1 ? "member has" : "members have"} this role. Move them to another role first.`);
  const d = { ...db, roles: db.roles.filter(x => x.id !== id) };
  audit(d, ctx, "role.delete", r.name);
  return d;
}

// ── manager PIN override ─────────────────────────────────────────────────────────
/**
 * A cashier action that needs a higher permission: an active member whose role has `permission` enters their PIN.
 * Grants that one action only. Both people are written to the audit log.
 */
export function pinApprover(db: ShopDb, pin: string, permission: Permission): Member | null {
  return db.members.find(m => m.status === "active" && m.pin && m.pin === pin && memberAllows(db, m, permission)) ?? null;
}
export function logOverrideTx(db: ShopDb, approver: Member, permission: Permission, reason: string, ctx: Ctx): ShopDb {
  const d = { ...db };
  audit(d, ctx, "pin.override", permission, { detail: `${reason} · approved by ${approver.name}` });
  return d;
}

/** Seed / migration: the owner plus the two demo staff the seeded sales are attributed to (s2 cashier, s3 manager). */
export function defaultTeam(owner: { name: string; phone: string }, now: string, invites: ShopDb["invites"] = []): Pick<ShopDb, "members" | "roles"> {
  const ROLE: Record<string, string> = { manager: "role_manager", cashier: "role_cashier", stock: "role_inventory" };
  const members: Member[] = [
    { id: "s1", name: owner.name, phone: owner.phone || "+8801700000000", roleId: "role_owner", branchIds: [], status: "active", pin: "1234", owner: true, createdAt: now, lastActiveAt: now },
    { id: "s2", name: "Arif Hasan", phone: "+8801712345678", roleId: "role_cashier", branchIds: [], status: "active", pin: "2580", createdAt: now, lastActiveAt: now },
    { id: "s3", name: "Shirin Sultana", phone: "+8801812345679", roleId: "role_manager", branchIds: [], status: "active", pin: "1357", createdAt: now, lastActiveAt: now },
    ...invites.map((iv, i) => ({ id: `inv${i + 1}`, name: iv.phone, phone: normPhone(iv.phone) ?? iv.phone, roleId: ROLE[iv.role] ?? "role_cashier", branchIds: [], status: "invited" as const, pin: "", createdAt: iv.at })),
  ];
  return { members, roles: systemRoles() };
}
