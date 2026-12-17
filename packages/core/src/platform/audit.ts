// Groups of audit lines in Super Admin's log, by the start of the action's name. The first match wins.
export const AUDIT_GROUPS: [prefix: string, group: string][] = [
  ["billing.", "billing"], ["coupon.", "coupon"], ["tenant.override", "override"], ["tenant.status", "lifecycle"], ["tenant.delete", "lifecycle"], ["tenant.addon", "addon"], ["tenant.", "tenant"],
  ["design.", "catalogue"], ["store.", "tenant"], ["gateway.", "settings"], ["courier.", "settings"],
  ["plan.", "plan"], ["addon.", "addon"], ["feature.", "catalogue"], ["application.", "application"], ["auth.", "auth"], ["user.", "auth"],
  ["support.", "support"], ["settings.", "settings"], ["team.", "team"], ["flag.", "flag"], ["announcement.", "announcement"], ["ticket.", "support"], ["platform.", "auth"], ["pin.", "auth"], ["device.", "settings"], ["database.", "settings"],
];
/** Lines of a shop that no group names belong to the shop, the rest to the settings. */
export const auditGroup = (action: string, ofShop: boolean): string => AUDIT_GROUPS.find(([p]) => action.startsWith(p))?.[1] ?? (ofShop ? "tenant" : "settings");
