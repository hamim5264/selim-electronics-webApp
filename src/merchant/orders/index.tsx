// Online orders module: /:shop/admin/orders, /orders/new, /orders/:id and /orders/:id/edit
import { useShop } from "../../data/shop/store";
import ManualOrder from "./ManualOrder";
import OrderDetail from "./OrderDetail";
import OrderInbox from "./OrderInbox";

export default function OrdersModule({ sub }: { sub: string[] }) {
  const edit = useShop(d => (sub[1] === "edit" ? d.orders.find(o => o.id === sub[0]) : undefined));
  if (sub[0] === "new") return <ManualOrder />;
  if (edit) return <ManualOrder key={edit.id} edit={edit} />;
  if (sub[0]) return <OrderDetail id={sub[0]} />;
  return <OrderInbox />;
}
