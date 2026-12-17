// Serials for the command palette: asked from the server once the typing pauses.
import type { SerialPage } from "@devengine/contracts/serials";
import { shopConnected } from "../../data/shop/connected";
import { useServerList, useTyped, withQuery } from "../../data/shop/serverList";
import { useEntitlement } from "../../entitlements";
import { toAsciiDigits } from "../../i18n/format";
import { useCan } from "../access";

export function useSerialSearch(q: string, open: boolean) {
  const can = useCan(), { can: plan } = useEntitlement(), typed = useTyped(toAsciiDigits(q));
  // at least four signs with a digit among them: names of people and pages aren't serials
  const asks = open && shopConnected && typed.length >= 4 && /\d/.test(typed) && plan("pack.electronics") && can("stock.view");
  const list = useServerList<SerialPage>(asks ? withQuery("/stock/serials", { q: typed, limit: 6 }) : null);
  return asks ? list.rows ?? [] : [];
}
