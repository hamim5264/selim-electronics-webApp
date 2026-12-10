// Customers module: /:shop/admin/customers and /:shop/admin/customers/:id
import CustomerList from "./CustomerList";
import CustomerProfile from "./CustomerProfile";

export default function CustomersModule({ sub }: { sub: string[] }) {
  return sub[0] ? <CustomerProfile id={sub[0]} /> : <CustomerList />;
}
