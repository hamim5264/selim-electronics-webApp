// Super Admin → Store designs → Preview: the whole website of a theme or template, as a shop's visitors would see it,
// filled with a made-up shop. Opened on demand, so the store's pages load only then.
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sampleOf } from "../../merchant/online-store/samples";
import StoreFrame, { type Device, type StoreLang } from "../../storefront/StoreFrame";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { useEscAndLock } from "../../ui/Sheet";
import { designExample } from "./designExamples";

export default function DesignPreview({ kind, keys, start, onClose }: { kind: "theme" | "template"; /** the designs on the page, for Previous and Next */ keys: string[]; start: string; onClose: () => void }) {
  const [key, setKey] = useState(start);
  const [device, setDevice] = useState<Device>(() => (window.innerWidth < 768 ? "phone" : "desktop"));
  const [lang, setLang] = useState<StoreLang>("en");
  const ref = useRef<HTMLDivElement>(null);
  useEscAndLock(true, onClose, ref);
  const ex = useMemo(() => designExample(kind, key), [kind, key]);
  const i = keys.indexOf(key), step = (by: number) => setKey(keys[(i + by + keys.length) % keys.length]);
  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" aria-label={`Preview: ${ex.name}`} className="fixed inset-0 z-50 flex flex-col bg-neutral-100">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-200 bg-white px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-bold">{ex.name}</h2>
          <p className="text-[12px] text-neutral-500">Example shop. The products, prices and words are made up.</p>
        </div>
        <div className="order-last flex w-full flex-wrap items-center gap-2 lg:order-none lg:w-auto">
          <SegmentedControl size="sm" value={device} onChange={setDevice} options={[{ value: "phone", label: "Phone" }, { value: "tablet", label: "Tablet" }, { value: "desktop", label: "Computer" }]} />
          <SegmentedControl size="sm" value={lang} onChange={setLang} options={[{ value: "en", label: "English" }, { value: "bn", label: "বাংলা" }]} />
        </div>
        <div className="flex items-center gap-1.5">
          {keys.length > 1 && <><Button size="sm" variant="secondary" icon="chevronLeft" aria-label="Previous design" onClick={() => step(-1)} /><Button size="sm" variant="secondary" icon="chevronRight" aria-label="Next design" onClick={() => step(1)} /></>}
          <Button size="sm" variant="primary" icon="x" onClick={onClose}>Close</Button>
        </div>
      </header>
      <div className="min-h-0 flex-1"><StoreFrame key={key} info={ex.info} sections={ex.sections} device={device} lang={lang} setLang={setLang} samples={sampleOf} /></div>
    </div>,
    document.body,
  );
}
