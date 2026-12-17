// Customers module: /:shop/admin/customers and /:shop/admin/customers/:id
import CustomerList from "./CustomerList";
import { shopConnected } from "../../data/shop/connected";
import ConnectedCustomers from "./ConnectedCustomers";
import CustomerProfile from "./CustomerProfile";

export default function CustomersModule({ sub }: { sub: string[] }) {
  if (sub[0]) return <CustomerProfile key={sub[0]} id={sub[0]} />;
  return shopConnected ? <ConnectedCustomers /> : <CustomerList />;
}
