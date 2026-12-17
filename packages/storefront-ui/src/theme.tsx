// A theme as CSS: variables for its colours and sizes, data attributes for its look (store.css draws cards, buttons and
// the header from them).
import { lookOf } from "@devengine/core/looks";
import type { ThemeDoc, ThemeLook } from "@devengine/core/storefront";

const SANS = "var(--font-inter), 'Noto Sans Bengali', sans-serif";
/** Body text and headings. The last three designs bring letters of their own, for headings only (fonts.css). */
const HEADS: Partial<Record<ThemeLook["font"], string>> = { display: "'SF Fraunces', 'SF Fraunces Wait', 'SF Tiro', Georgia, 'Noto Serif Bengali', serif", grotesk: `'SF Bricolage', 'SF Bricolage Wait', ${SANS}`, tech: `'SF Sora', 'SF Sora Wait', ${SANS}` };
const FONTS: Record<ThemeLook["font"], string> = {
  display: SANS, grotesk: SANS, tech: SANS,
  sans: "var(--font-inter), 'Noto Sans Bengali', sans-serif",
  serif: "Georgia, 'Iowan Old Style', 'Noto Serif Bengali', 'Noto Sans Bengali', serif",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Noto Sans Bengali', system-ui, sans-serif",
};
export function themeAttrs(t: ThemeDoc) {
  const l = lookOf(t);
  return { "data-sf-card": l.card, "data-sf-btn": l.button, "data-sf-header": l.header, "data-sf-font": l.font, "data-sf-motion": l.motion ?? "calm" };
}
const lum = (hex: string) => {
  const h = hex.replace("#", ""); const n = h.length === 3 ? h.split("").map(x => x + x).join("") : h.slice(0, 6);
  return [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** The accent darkened (or lightened on dark backgrounds) until text in it reaches WCAG AA (4.5:1) on the store background. */
export function accentInk(accent: string, bg: string): string {
  if (!/^#[0-9a-f]{3,8}$/i.test(accent) || !/^#[0-9a-f]{3,8}$/i.test(bg)) return accent;
  const dark = lum(bg) > 0.4;
  const n = accent.length === 4 ? "#" + accent.slice(1).split("").map(x => x + x).join("") : accent.slice(0, 7);
  const rgb = [1, 3, 5].map(i => parseInt(n.slice(i, i + 2), 16));
  for (let k = 0; k <= 1.0001; k += 0.05) {
    const c = "#" + rgb.map(v => Math.round(dark ? v * (1 - k) : v + (255 - v) * k).toString(16).padStart(2, "0")).join("");
    if (ratio(c, bg) >= 4.5) return c;
  }
  return dark ? "#000000" : "#ffffff";
}
/** CSS variables for the theme tokens (used as bg-[var(--sf-primary)] etc.). */
export function themeVars(t: ThemeDoc): React.CSSProperties {
  const { font } = lookOf(t);
  return {
    ["--sf-font" as string]: FONTS[font], ["--sf-head" as string]: HEADS[font] ?? FONTS[font],
    ["--sf-primary" as string]: t.tokens.primary, ["--sf-accent" as string]: t.tokens.accent, ["--sf-accent-ink" as string]: accentInk(t.tokens.accent, t.tokens.bg), ["--sf-bg" as string]: t.tokens.bg,
    ["--sf-text" as string]: t.tokens.text, ["--sf-radius" as string]: `${t.tokens.radius}px`, fontSize: `${16 * t.tokens.fontScale}px`,
    background: t.tokens.bg, color: t.tokens.text,
  };
}
