// Which size chart a product shows: its own, its main product's, then its category's and that one's parent.
type P = { id: string; sizeChartId?: string | null; parentId?: string | null; categoryId?: string | null };
type C = { id: string; sizeChartId?: string | null; parentId?: string | null };
export function chartIdFor(p: P, productOf: (id: string) => P | undefined, categoryOf: (id: string) => C | undefined): string | null {
  const parent = p.parentId ? productOf(p.parentId) : undefined;
  const own = p.sizeChartId ?? parent?.sizeChartId;
  if (own) return own;
  const catId = p.categoryId ?? parent?.categoryId, cat = catId ? categoryOf(catId) : undefined;
  return cat?.sizeChartId ?? (cat?.parentId ? categoryOf(cat.parentId)?.sizeChartId : undefined) ?? null;
}
