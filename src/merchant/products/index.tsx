// Products module router: list, editor, setup lists, import and labels.
import ProductEditor from "./ProductEditor";
import ProductImport from "./Import";
import ProductList from "./ProductList";
import Labels from "./Labels";
import Setup, { type SetupTab } from "./Setup";

const SETUP: SetupTab[] = ["categories", "brands", "units", "price-lists", "size-charts"];

export default function ProductsModule({ sub }: { sub: string[] }) {
  const [a, b, c] = sub;
  if (!a) return <ProductList />;
  if ((SETUP as string[]).includes(a)) return <Setup tab={a as SetupTab} />;
  if (a === "import") return <ProductImport />;
  if (a === "labels") return <Labels grnId={b === "grn" ? c : undefined} />;
  if (a === "new") return <ProductEditor key="new" />;
  return <ProductEditor key={a} id={a} />;
}
