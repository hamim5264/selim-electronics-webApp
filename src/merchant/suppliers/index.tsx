// Suppliers module: /:shop/admin/suppliers and /:shop/admin/suppliers/:id (the ledger).
import SupplierLedger from "./SupplierLedger";
import SupplierList from "./SupplierList";

export default function SuppliersModule({ sub, payablesOnly }: { sub: string[]; payablesOnly?: boolean }) {
  return sub[0] ? <SupplierLedger id={sub[0]} /> : <SupplierList payablesOnly={payablesOnly} />;
}
