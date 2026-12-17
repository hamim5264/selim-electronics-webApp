// The little a visitor's browser needs to know about designs: how each theme draws things, and which sections have
// nothing to show yet. Kept apart from themes.ts, whose texts are only for the shop's editor.
import type { SectionInstance, ThemeDoc, ThemeLook } from "./storefront.ts";

type L = ThemeLook;
const look = (font: L["font"], card: L["card"], button: L["button"], header: L["header"], motion: L["motion"] = "calm"): L => ({ font, card, button, header, motion });
export const LOOKS: Record<string, ThemeLook> = {
  bazaar: look("sans", "border", "solid", "classic"),
  gadget: look("sans", "border", "solid", "classic"),
  bou: look("serif", "flat", "solid", "centered"),
  minimal: look("sans", "flat", "outline", "centered"),
  mart: look("rounded", "shadow", "pill", "dark"),
  care: look("rounded", "border", "pill", "classic"),
  noir: look("serif", "flat", "outline", "dark"),
  utsob: look("rounded", "shadow", "pill", "dark", "lively"),
  nibash: look("display", "border", "solid", "classic"),
  mohol: look("display", "flat", "outline", "dark", "lively"),
  tanti: look("display", "flat", "outline", "centered", "lively"),
  rosona: look("grotesk", "border", "pill", "dark"),
  adda: look("display", "flat", "solid", "centered"),
  volt: look("tech", "border", "solid", "dark", "lively"),
  kernel: look("tech", "border", "solid", "classic"),
  orbit: look("grotesk", "shadow", "pill", "classic", "lively"),
  rup: look("display", "flat", "pill", "centered"),
  nirjash: look("display", "flat", "outline", "centered", "lively"),
  ghor: look("grotesk", "flat", "solid", "classic"),
  shobuj: look("grotesk", "shadow", "pill", "classic", "lively"),
  arogyo: look("rounded", "border", "pill", "classic"),
  pathshala: look("grotesk", "border", "solid", "classic"),
  jatra: look("grotesk", "shadow", "pill", "classic"),
  karigor: look("tech", "border", "solid", "dark"),
  alankar: look("display", "flat", "outline", "centered", "lively"),
  canvas: look("grotesk", "flat", "solid", "classic", "lively"),
};
/** The theme's look, filled in for stores saved before themes had one. */
export const lookOf = (d: Pick<ThemeDoc, "themeKey" | "look">): ThemeLook => ({ ...(LOOKS[d.themeKey] ?? LOOKS.bazaar), ...d.look });

/** Sections that are lists the shop fills in itself, and the setting that holds the list. */
export const LIST_OF: Partial<Record<SectionInstance["type"], string>> = { testimonials: "quotes", features: "items", listings: "items", gallery: "items", stats: "items", steps: "items", pricing: "items", faq: "items", marquee: "items" };
/** Nothing of the shop's own in it yet: the website leaves the section out, the editor shows an example. */
export function emptySection(s: Pick<SectionInstance, "type" | "settings">): boolean {
  if (s.type === "image_text") return !s.settings.heading && !s.settings.text && !s.settings.image;
  if (s.type === "visit") return !s.settings.address && !s.settings.hours && !s.settings.map;
  const key = LIST_OF[s.type];
  if (!key) return false;
  const list = s.settings[key];
  return !Array.isArray(list) || !list.some(x => (typeof x === "string" ? x : s.type === "gallery" ? x?.image : x?.text || x?.name));
}
/** What the header lists when the shop lets the home page make its menu. */
export const menuSections = (home: SectionInstance[]) => home.filter(s => !s.hidden && typeof s.settings.nav === "string" && s.settings.nav && !emptySection(s)).slice(0, 6);
