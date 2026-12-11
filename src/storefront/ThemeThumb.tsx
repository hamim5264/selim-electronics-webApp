// A small drawing of a theme (header, cards, buttons) in its own colours, for pickers.
import type { ThemeMeta } from "../data/shop/themes";

export default function ThemeThumb({ t }: { t: ThemeMeta }) {
  const k = t.tokens, l = t.look;
  const r = Math.min(k.radius, 10);
  const btn = l.button === "pill" ? 999 : r;
  return (
    <span className="block overflow-hidden rounded-lg ring-1 ring-black/10" style={{ background: k.bg }} aria-hidden>
      <span className={`flex h-4 items-center px-1.5 ${l.header === "centered" ? "justify-center" : ""}`} style={{ background: l.header === "dark" ? k.primary : "#fff" }}>
        <span className="h-1.5 w-7 rounded-full" style={{ background: l.header === "dark" ? "#fff" : k.text, fontFamily: l.font }} />
      </span>
      <span className="grid grid-cols-3 gap-1 p-1.5">
        {[0, 1, 2].map(i => (
          <span key={i} className="block p-0.5" style={{ borderRadius: r / 2, background: l.card === "flat" ? "transparent" : "#fff", boxShadow: l.card === "shadow" ? "0 2px 6px -2px rgba(0,0,0,.25)" : l.card === "border" ? "inset 0 0 0 1px rgba(0,0,0,.08)" : "none" }}>
            <span className="block h-5" style={{ borderRadius: r / 2, background: `color-mix(in srgb, ${k.primary} 14%, white)` }} />
            <span className="mt-0.5 block h-1.5" style={{ borderRadius: btn, background: l.button === "outline" ? "transparent" : k.primary, boxShadow: l.button === "outline" ? `inset 0 0 0 1px ${k.primary}` : "none" }} />
          </span>
        ))}
      </span>
    </span>
  );
}
