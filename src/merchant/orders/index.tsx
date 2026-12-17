// Online orders module: /:shop/admin/orders, /orders/new, /orders/:id and /orders/:id/edit
import { useEffect, useState } from "react";
import type { DraftView } from "@devengine/contracts/growth";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useShopTenant } from "../../data/shop/store";
import { useOrder } from "../../data/shop/useOrders";
import ManualOrder from "./ManualOrder";
import OrderDetail, { OrderMissing } from "./OrderDetail";
import OrderInbox from "./OrderInbox";

/** The form starts from the order as it is now, not from what a list showed a while ago. */
function EditOrder({ id }: { id: string }) {
  const { order, fresh, error } = useOrder(id);
  return order && fresh && !error ? <ManualOrder key={id} edit={order} /> : <OrderMissing loading={!fresh} error={error} />;
}

/** An order for somebody who left the website's checkout. */
function FromDraft({ id }: { id: string }) {
  const t = useShopTenant(), [draft, setDraft] = useState<DraftView | null>(null), [error, setError] = useState("");
  useEffect(() => { shopApi<DraftView>(t, "GET", `/unfinished/${encodeURIComponent(id)}`).then(setDraft, e => setError(errorText(e))); }, [t.slug, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return draft ? <ManualOrder key={id} draft={draft} /> : <OrderMissing loading={!error} error={error} />;
}

export default function OrdersModule({ sub }: { sub: string[] }) {
  if (sub[0] === "new") return sub[1] ? <FromDraft id={sub[1]} /> : <ManualOrder />;
  if (sub[1] === "edit") return <EditOrder id={sub[0]} />;
  if (sub[0]) return <OrderDetail key={sub[0]} id={sub[0]} />;
  return <OrderInbox />;
}
