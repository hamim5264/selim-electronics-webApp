// A shop's website inside an iframe, scaled to fit, so its breakpoints follow the chosen device's width and not the
// window's. Nothing in it can be bought or written. Used by the shop's theme editor and by Super Admin.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import type { StorePreview } from "@devengine/contracts/online-store";
import type { StoreInfo } from "@devengine/contracts/storefront";
import { HomePage } from "@devengine/storefront-ui/browse";
import type { StoreClient } from "@devengine/storefront-ui/client";
import { StoreShell } from "@devengine/storefront-ui/layout";
import { StoreLocaleProvider } from "@devengine/storefront-ui/locale";
import { StoreProvider, type StoreNav } from "@devengine/storefront-ui/store";

export type Device = "phone" | "tablet" | "desktop";
export type StoreLang = ComponentProps<typeof StoreLocaleProvider>["lang"];
const WIDTH: Record<Device, number> = { phone: 390, tablet: 768, desktop: 1280 };
const PAD = 32;
const NAV: StoreNav = { href: () => "#", go: () => {} };
/** A preview never asks for anything (StoreProvider `preview`). */
const NOBODY = {} as StoreClient;

export default function StoreFrame({ info, sections, device, lang, setLang, at = null, samples }: {
  info: StoreInfo; sections: StorePreview["sections"]; device: Device; lang: StoreLang; setLang: (l: StoreLang) => void; /** the section to scroll to */ at?: string | null; samples?: ComponentProps<typeof StoreProvider>["samples"];
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  // the iframe wears the app's styles, also after Vite's hot reload changes them
  useEffect(() => {
    const f = frame.current; if (!f) return;
    const dress = () => {
      const doc = f.contentDocument; if (!doc) return;
      doc.head.innerHTML = "";
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(n => doc.head.appendChild(n.cloneNode(true)));
    };
    const mount = () => { const doc = f.contentDocument; if (!doc) return; dress(); doc.body.style.margin = "0"; setBody(doc.body); };
    if (f.contentDocument?.readyState === "complete") mount();
    f.addEventListener("load", mount);
    const mo = new MutationObserver(dress);
    mo.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => { f.removeEventListener("load", mount); mo.disconnect(); };
  }, []);
  // a link in the store would load this app inside the preview
  useEffect(() => {
    if (!body) return;
    const stop = (e: Event) => { if ((e.target as Element).closest?.("a, form")) e.preventDefault(); };
    body.addEventListener("click", stop, true); body.addEventListener("submit", stop, true);
    return () => { body.removeEventListener("click", stop, true); body.removeEventListener("submit", stop, true); };
  }, [body]);
  useEffect(() => {
    const el = at && body?.querySelector(`[data-sec="${CSS.escape(at)}"]`);
    if (el) el.ownerDocument.defaultView?.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + el.ownerDocument.defaultView.scrollY - 90), behavior: "smooth" });
  }, [at, body]);
  const width = WIDTH[device];
  const scale = Math.min(1, (box.w - PAD) / width);
  const height = Math.max(400, (box.h - PAD) / scale);
  return (
    <div ref={wrap} className="relative h-full w-full overflow-hidden">
      <div className="absolute left-1/2 top-4 origin-top overflow-hidden rounded-xl bg-white shadow-[0_10px_40px_-12px_rgba(0,0,0,0.25)] ring-1 ring-black/10" style={{ width, height, transform: `translateX(-50%) scale(${scale})` }}>
        <iframe ref={frame} title="Store preview" className="h-full w-full border-0" />
        {body && createPortal(
          <StoreLocaleProvider lang={lang} setLang={setLang}>
            <StoreProvider info={info} client={NOBODY} nav={NAV} preview samples={samples}><StoreShell><HomePage sections={sections} /></StoreShell></StoreProvider>
          </StoreLocaleProvider>,
          body,
        )}
      </div>
    </div>
  );
}
