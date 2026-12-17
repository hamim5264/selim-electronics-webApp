// A template as a small picture of its page: header, the real drawing of its hero, and a block for each section, in the
// colours of the theme it was made for. The drawing moves while it is pointed at.
import { useMemo } from "react";
import type { SectionInstance } from "@devengine/core/storefront";
import { LOOKS } from "@devengine/core/looks";
import { Art } from "@devengine/storefront-ui/hero";
import { themeMeta, type TemplateMeta } from "../data/shop/themes";

const s = (x: SectionInstance, k: string) => (typeof x.settings[k] === "string" ? (x.settings[k] as string) : "");
const Bar = ({ w, h = 3, c = "currentColor", o = 1 }: { w: string; h?: number; c?: string; o?: number }) => <span className="block rounded-full" style={{ width: w, height: h, background: c, opacity: o }} />;

export default function TemplateThumb({ t, className = "" }: { t: TemplateMeta; className?: string }) {
  const home = useMemo(() => t.build("Your business"), [t]), theme = themeMeta(t.theme ?? "bazaar"), k = theme.tokens, look = LOOKS[theme.key];
  const hero = home.find(x => x.type === "hero"), layout = hero ? s(hero, "layout") : "", dark = hero ? hero.settings.dark !== false : false, art = hero ? s(hero, "art") : "";
  const heroBg = dark ? k.primary : `color-mix(in srgb, ${k.accent} 10%, ${k.bg})`, ink = dark ? "#fff" : k.text, r = Math.min(8, k.radius / 2);
  const words = <span className={`block space-y-1 ${layout === "center" ? "flex flex-col items-center" : ""}`}><Bar w="90%" h={6} /><Bar w="64%" h={6} /><Bar w="76%" o={0.5} /><span className="mt-1.5! block" style={{ width: 34, height: 9, borderRadius: look.button === "pill" ? 9 : r / 2, background: dark ? "#fff" : k.primary }} /></span>;
  const tile = (n: number, h: number, o: { round?: boolean; cols?: number } = {}) => <span className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${o.cols ?? n}, 1fr)` }}>{Array.from({ length: n }, (_, i) => <span key={i} className="block" style={{ height: h, borderRadius: o.round ? 99 : r, background: `color-mix(in srgb, ${i % 3 === 1 ? k.accent : k.primary} ${14 + (i % 3) * 6}%, white)` }} />)}</span>;
  const block = (x: SectionInstance) => {
    switch (x.type) {
      case "categories": return tile(6, 16, { round: s(x, "style") === "circle" });
      case "products": return tile(4, 30);
      case "flash_sale": return <span className="block p-1.5" style={{ borderRadius: r, background: `color-mix(in srgb, ${k.accent} 18%, white)` }}>{tile(4, 20)}</span>;
      case "listings": return s(x, "layout") === "wide" ? tile(2, 44) : tile(s(x, "layout") === "people" ? 4 : 3, 38);
      case "gallery": return <span className="grid grid-cols-4 grid-rows-2 gap-1" style={{ height: 44 }}><span className="col-span-2 row-span-2" style={{ background: `color-mix(in srgb, ${k.primary} 30%, white)`, borderRadius: r }} />{[0, 1, 2, 3].map(i => <span key={i} style={{ background: `color-mix(in srgb, ${i % 2 ? k.accent : k.primary} 18%, white)`, borderRadius: r }} />)}</span>;
      case "menu": return <span className="grid grid-cols-2 gap-x-3 gap-y-1.5">{[70, 55, 62, 48].map(w => <span key={w} className="flex items-center justify-between"><Bar w={`${w}%`} o={0.35} /><Bar w="14%" c={k.accent} /></span>)}</span>;
      case "features": case "steps": return <span className="grid grid-cols-3 gap-2">{[0, 1, 2].map(i => <span key={i} className="block space-y-1"><span className="block h-2 w-2 rounded-full" style={{ background: k.accent }} /><Bar w="70%" o={0.5} /><Bar w="92%" o={0.2} /></span>)}</span>;
      case "pricing": return <span className="grid grid-cols-3 gap-1.5">{[0, 1, 2].map(i => <span key={i} className="block h-9" style={{ borderRadius: r, background: i === 1 ? k.primary : "#fff", boxShadow: "inset 0 0 0 1px rgb(0 0 0 / .1)" }} />)}</span>;
      case "stats": return <span className="flex justify-between">{[0, 1, 2, 3].map(i => <span key={i} className="block h-3 w-7 rounded-sm" style={{ background: k.primary }} />)}</span>;
      case "image_text": return <span className="grid grid-cols-2 items-center gap-2"><span className="block h-8" style={{ borderRadius: r, background: `color-mix(in srgb, ${k.primary} 24%, white)` }} /><span className="space-y-1"><Bar w="80%" h={4} o={0.6} /><Bar w="95%" o={0.2} /></span></span>;
      case "enquiry": return <span className="grid grid-cols-2 gap-2 p-2" style={{ background: k.primary, borderRadius: r }}><Bar w="80%" h={5} c="#fff" /><span className="block h-6 rounded-sm bg-white" /></span>;
      case "marquee": return <span className="flex gap-2 overflow-hidden">{[30, 22, 36, 26, 30].map((w, i) => <Bar key={i} w={`${w}px`} h={5} o={0.4} />)}</span>;
      default: return null;
    }
  };
  return (
    <span aria-hidden className={`block overflow-hidden ${className}`} style={{ background: k.bg, color: k.text, ["--sf-primary" as string]: k.primary, ["--sf-accent" as string]: k.accent, ["--sf-bg" as string]: k.bg }}>
      <span className="flex h-5 items-center justify-between px-3" style={{ background: look.header === "dark" ? k.primary : "#fff", color: look.header === "dark" ? "#fff" : k.text }}><Bar w="34px" h={5} /><span className="flex gap-1.5">{[0, 1, 2].map(i => <Bar key={i} w="14px" o={0.45} />)}</span></span>
      {hero && (
        <span className="relative block overflow-hidden" style={{ background: heroBg, color: ink, height: layout === "stage" ? 150 : layout === "center" ? 160 : 122 }}>
          {layout === "center" ? <><span className="mx-auto block w-2/3 pt-4">{words}</span>{art && <Art name={art} dark={dark} still className="mx-auto h-[82px] w-[110px]" />}</>
            : layout === "stage" ? <>{art === "skyline" ? <Art name={art} dark wide still className="absolute inset-x-0 bottom-0 h-[74%]" /> : art && <Art name={art} dark still className="absolute bottom-2 right-2 top-2 w-[50%]" />}<span className="absolute left-4 top-6 block w-[42%]">{words}</span></>
              : !layout || layout === "banner" ? <span className="block w-3/5 px-4 pt-8">{words}</span>
              : <span className="grid h-full grid-cols-2 items-center gap-2 px-4">{words}{art ? <Art name={art} dark={dark} still className="h-[108px]" /> : <span className="block h-[70px]" style={{ borderRadius: r * 2, background: dark ? "rgb(255 255 255 / .12)" : `color-mix(in srgb, ${k.primary} 16%, white)` }} />}</span>}
        </span>
      )}
      <span className="block space-y-3 p-3">{home.filter(x => x.type !== "hero").map(x => ({ id: x.id, el: block(x) })).filter(x => x.el).slice(0, 5).map(x => <span key={x.id} className="block">{x.el}</span>)}</span>
    </span>
  );
}
