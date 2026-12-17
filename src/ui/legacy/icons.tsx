export const Icon = ({ d, size = 16, stroke = 1.5 }: { d: string; size?: number; stroke?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export { icons } from "@devengine/storefront-ui/Icon";

// ─── Design tokens ────────────────────────────────────────────────────────────
export const fmt = (n: number) => "৳ " + n.toLocaleString("en-BD");
