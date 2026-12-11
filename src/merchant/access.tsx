// Who is using the shop admin, and what they may do (docs/phase-G §5.1).
// useCan(key) = the member's role allows it && the plan includes its feature && the lifecycle allows writes.
// Demo: the acting member is switched from Demo controls (phase H: the signed-in user).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { setActorName } from "../data/shop/actions";
import { useShop, useShopTenant } from "../data/shop/store";
import { featureFor, memberAllows, roleOf } from "../data/shop/team";
import type { Member, Permission, Role } from "../data/shop/types";
import { useEntitlement } from "../entitlements";

type ActorCtx = { member: Member; role: Role | undefined; setActing: (id: string) => void };
const Ctx = createContext<ActorCtx | null>(null);
const key = (tenantId: string) => `devengine_actor_${tenantId}`;

export function ActorProvider({ children }: { children: React.ReactNode }) {
  const t = useShopTenant();
  const members = useShop(d => d.members);
  const roles = useShop(d => d.roles);
  const [id, setId] = useState(() => sessionStorage.getItem(key(t.id)) ?? "");
  const owner = members.find(m => m.owner) ?? members[0];
  const member = members.find(m => m.id === id && m.status === "active") ?? owner;
  useEffect(() => { setActorName(t.id, member?.name ?? t.ownerName); }, [t.id, t.ownerName, member?.name]);
  const setActing = useCallback((next: string) => { sessionStorage.setItem(key(t.id), next); setId(next); }, [t.id]);
  const value = useMemo(() => ({ member, role: roleOf({ roles }, member), setActing }), [member, roles, setActing]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useActor(): ActorCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useActor must be used inside <ActorProvider>");
  return c;
}

/** The one permission check: `const can = useCan(); can("sales.void")`, `can("products.edit", { write: true })`. */
export function useCan() {
  const { member } = useActor();
  const roles = useShop(d => d.roles);
  const ent = useEntitlement();
  return useCallback((perm: Permission, opts: { write?: boolean } = {}) => {
    if (!memberAllows({ roles }, member, perm)) return false;
    const f = featureFor(perm);
    if (f && !ent.can(f)) return false;
    if (opts.write && ent.effective.mode !== "full") return false;
    return true;
  }, [member, roles, ent]);
}

/** Role-only check (no plan or lifecycle): decides what the navigation shows. */
export function useRoleCan() {
  const { member } = useActor();
  const roles = useShop(d => d.roles);
  return useCallback((perm: Permission) => memberAllows({ roles }, member, perm), [member, roles]);
}

/** Who gets "owner" vs "manager" notification rules. */
export function useNoticeAudience(): "owner" | "manager" | "none" {
  const { member, role } = useActor();
  if (member.owner) return "owner";
  return role && (role.id === "role_manager" || role.permissions.includes("settings.manage")) ? "manager" : "none";
}

/** Nav id → the view permission it needs. Pages without an entry are open to everyone signed in. */
export const NAV_PERMISSION: Record<string, Permission> = {
  pos: "pos.view", sales: "sales.view", products: "products.view", categories: "products.view", labels: "products.view",
  inventory: "stock.view", transfers: "stock.view", purchases: "purchases.view", customers: "customers.view", khata: "khata.view",
  suppliers: "suppliers.view", "supplier-payables": "suppliers.view", staff: "staff.view", orders: "orders.view", delivery: "orders.view",
  "online-store": "store.view", promotions: "promotions.view", "gift-cards": "promotions.view", loyalty: "promotions.view",
  cash: "cash.view", expenses: "expenses.view", finance: "reports.profit.view", reports: "reports.view", billing: "billing.view", settings: "settings.view",
};

/** Nav id → the permissions that let a member change things there (any one is enough). Read by useWritable. */
export const WRITE_PERMISSION: Record<string, Permission[]> = {
  pos: ["pos.create"], sales: ["pos.create"], products: ["products.create", "products.edit"], categories: ["products.edit"], labels: ["products.view"],
  inventory: ["stock.edit", "stock.adjust"], transfers: ["stock.edit"], purchases: ["purchases.create", "purchases.edit"],
  customers: ["customers.create", "customers.edit"], khata: ["khata.write"], suppliers: ["suppliers.create", "suppliers.edit"], "supplier-payables": ["suppliers.edit"],
  orders: ["orders.create", "orders.edit"], delivery: ["orders.ship", "orders.edit"], "online-store": ["store.edit"],
  promotions: ["promotions.create", "promotions.edit"], "gift-cards": ["promotions.create"], loyalty: ["promotions.edit"],
  cash: ["cash.open_close"], expenses: ["expenses.create", "expenses.edit"], settings: ["settings.manage"], staff: ["staff.manage"], billing: ["billing.manage"],
};

/** Role check that also works outside ActorProvider (then it allows everything). */
export function useRoleAllows(): (perm: Permission) => boolean {
  const c = useContext(Ctx);
  return useCallback((perm: Permission) => !c || !!c.member?.owner || !!c.role?.permissions.includes(perm), [c]);
}
