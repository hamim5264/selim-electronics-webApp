// Table on ≥768px, cards below. Includes loading, empty and error states.
import { EmptyState, ErrorState, Skeleton } from "./States";

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  align?: "left" | "right";
  width?: string;
  /** hide on tablet (768–1023) to save space */
  hideMd?: boolean;
};

export default function DataView<T>({
  rows,
  columns,
  rowKey,
  renderCard,
  onRowClick,
  loading,
  error,
  onRetry,
  empty,
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  renderCard: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: React.ReactNode;
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading && !rows) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    );
  }
  if (!rows || rows.length === 0) return <>{empty ?? <EmptyState />}</>;

  return (
    <>
      {/* phone: cards */}
      <ul className="space-y-2 md:hidden">
        {rows.map(r => (
          <li key={rowKey(r)}>
            <div
              role={onRowClick ? "button" : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? e => e.key === "Enter" && onRowClick(r) : undefined}
              className={`rounded-2xl border border-neutral-200 bg-white p-4 ${onRowClick ? "cursor-pointer active:bg-neutral-50" : ""}`}
            >
              {renderCard(r)}
            </div>
          </li>
        ))}
      </ul>
      {/* tablet and up: table */}
      <div className="hidden overflow-x-auto rounded-2xl border border-neutral-200 bg-white md:block">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
              {columns.map(c => (
                <th key={c.key} style={{ width: c.width }} className={`px-4 py-3 ${c.align === "right" ? "text-right" : ""} ${c.hideMd ? "md:hidden lg:table-cell" : ""}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? "opacity-60" : ""}>
            {rows.map(r => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`border-b border-neutral-100 last:border-0 ${onRowClick ? "cursor-pointer hover:bg-neutral-50" : ""}`}
              >
                {columns.map(c => (
                  <td key={c.key} className={`px-4 py-3 ${c.align === "right" ? "text-right tabular-nums" : ""} ${c.hideMd ? "md:hidden lg:table-cell" : ""}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
