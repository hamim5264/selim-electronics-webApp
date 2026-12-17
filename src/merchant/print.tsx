// Printing: one job at a time. Receipts and labels go straight to the printer this device is set up with (POS devices);
// everything else, and every device without one, uses the browser's print window.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEntitlement } from "../entitlements";
import { useShop } from "../data/shop/store";
import { getDevice, receiptPrinter, savedRegister, useDevice, type DevicePrinter } from "../hardware/device";
import { EscPos, colsFor, dotsFor } from "../hardware/escpos";
import { PrinterError, sendBytes, type DirectConnection } from "../hardware/printing";
import { PRINT_FONT, elementToBitmap, elementToLines } from "../hardware/render";
import { labelDots, tsplBitmap, zplBitmap } from "../hardware/tspl";
import { useLocale } from "../i18n";
import { useToast } from "../ui/Toast";

type Options = { /** open the cash drawer too */ drawer?: boolean; /** every child of the node is one label of this many mm */ label?: { w: number; h: number } };
type PrintJob = Options & { id: number; node: React.ReactNode; page: string; margin: string; /** by the print window, although this device has a printer */ window?: boolean };
let push: ((j: PrintJob) => void) | null = null;
let count = 0;
/** page: "80mm auto" for a receipt, "A4", "50mm 25mm"… */
export function printNode(node: React.ReactNode, page = "80mm auto", margin = "0", opts: Options = {}) {
  push?.({ id: ++count, node, page, margin, ...opts });
}

/** The receipt printer of the counter this device is. */
export function useReceiptPrinter(): DevicePrinter {
  const { tenant } = useEntitlement(), device = useDevice(), profiles = useShop(d => d.settings.printers);
  return receiptPrinter(device, profiles, savedRegister(tenant.id));
}

/** Why a printer didn't print, in words for the person at the counter. */
export function printerText(e: unknown, tr: (en: string, bn: string) => string): string {
  if (e instanceof Error && e.name === "NotFoundError") return tr("No printer was chosen", "কোনো প্রিন্টার বাছা হয়নি");
  if (e instanceof Error && e.name === "SecurityError") return tr("The browser didn't allow this. Press the button again.", "ব্রাউজার অনুমতি দেয়নি। আবার বোতাম চাপুন।");
  if (!(e instanceof PrinterError)) return tr("Couldn't reach the printer", "প্রিন্টারে পৌঁছানো যায়নি");
  if (e.code === "not_paired") return tr("This device isn't connected to its printer yet. Open POS devices and press Connect.", "এই ডিভাইসে প্রিন্টার এখনো যুক্ত হয়নি। POS ডিভাইস খুলে যুক্ত করুন চাপুন।");
  if (e.code === "busy") return tr("Windows or another program is holding this printer. Choose “Print window” in POS devices, or close the other program.", "Windows বা অন্য প্রোগ্রাম প্রিন্টারটি ধরে আছে। POS ডিভাইসে “প্রিন্ট উইন্ডো” বাছুন, বা অন্য প্রোগ্রাম বন্ধ করুন।");
  if (e.code === "unsupported") return tr("This device can't be used as a printer", "এটি প্রিন্টার হিসেবে চলবে না");
  return tr("The printer didn't answer. Check the cable, the power and the paper.", "প্রিন্টার সাড়া দেয়নি। তার, বিদ্যুৎ ও কাগজ দেখুন।");
}

/** Only for printers we talk to ourselves: with the print window, the printer's driver opens the drawer. */
export const openDrawer = (p: DevicePrinter): Promise<void> =>
  p.connection === "dialog" ? Promise.reject(new PrinterError("unsupported", "No direct printer")) : sendBytes("receipt", p.connection, new EscPos().init().drawer().bytes(), p.baud);

/** The drawer after money changed hands in cash, when this counter's printer is set to open it. */
export function useCashDrawer(): () => void {
  const p = useReceiptPrinter(), toast = useToast(), { tr } = useLocale();
  return () => {
    if (!p.drawerKick || p.connection === "dialog") return;
    openDrawer(p).catch(e => { if (getDevice().printer) toast(printerText(e, tr), "error"); });
  };
}

async function receiptBytes(el: HTMLElement, p: DevicePrinter, drawer: boolean): Promise<Uint8Array> {
  const out = new EscPos(), paper = el.querySelector<HTMLElement>("[data-paper] > *") ?? el, lines = p.bangla === "text" ? elementToLines(paper, colsFor(p.paper)) : null, picture = lines ? null : await elementToBitmap(paper, dotsFor(p.paper));
  for (let i = 0; i < p.copies; i++) {
    out.init();
    if (picture) out.raster(picture); else lines!.forEach(l => out.line(l));
    out.feed(3);
    if (p.autoCut) out.cut();
  }
  if (drawer) out.drawer();
  return out.bytes();
}
async function labelBytes(el: HTMLElement, size: { w: number; h: number }, language: "tspl" | "zpl"): Promise<Uint8Array[]> {
  const runs: { el: HTMLElement; n: number; html: string }[] = [];
  for (const c of el.querySelectorAll<HTMLElement>("[data-paper] > *")) {
    const last = runs[runs.length - 1];
    if (last?.html === c.innerHTML) last.n++; else runs.push({ el: c, n: 1, html: c.innerHTML });
  }
  const out: Uint8Array[] = [];
  for (const r of runs) {
    const b = await elementToBitmap(r.el, labelDots(size.w));
    out.push(language === "zpl" ? zplBitmap(b, r.n) : tsplBitmap(b, size, r.n));
  }
  return out;
}

/** Mount once (MerchantShell). */
export function PrintHost() {
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const printer = useReceiptPrinter(), device = useDevice(), toast = useToast(), { tr } = useLocale();
  const root = useRef<HTMLDivElement>(null), begun = useRef(0);
  useEffect(() => { push = j => setJobs(list => [...list, j]); return () => { push = null; }; }, []);
  const job = jobs[0], roll = !!job && /^(58|80)mm auto$/.test(job.page);
  const direct: DirectConnection | null = !job || job.window ? null : job.label ? (device.labels.connection === "dialog" ? null : device.labels.connection) : roll && printer.connection !== "dialog" ? printer.connection : null;
  const id = job ? `${job.id}${direct ? "" : "w"}` : "";
  useEffect(() => {
    if (!job) return;
    const next = () => setJobs(list => list.filter(j => j.id !== job.id));
    if (!direct) {
      const t = setTimeout(() => { window.print(); setTimeout(next, 300); }, 120);
      return () => clearTimeout(t);
    }
    if (begun.current === job.id) return; // React may run an effect twice: the paper would come out twice
    begun.current = job.id;
    void (async () => {
      await new Promise(r => setTimeout(r, 30));
      try {
        if (!root.current) return;
        if (job.label) for (const b of await labelBytes(root.current, job.label, device.labels.language)) await sendBytes("label", direct, b, device.labels.baud);
        else await sendBytes("receipt", direct, await receiptBytes(root.current, printer, !!job.drawer), printer.baud);
        next();
      } catch (e) {
        // a computer nobody set up (the owner's laptop) just gets the window
        if (job.label || device.printer || !(e instanceof PrinterError && e.code === "not_paired")) toast(printerText(e, tr), "error");
        setJobs(list => list.map(j => (j.id === job.id ? { ...j, window: true } : j)));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!job) return null;
  if (direct) {
    const mm = job.label ? job.label.w : printer.paper, cols = colsFor(printer.paper), text = !job.label && printer.bangla === "text";
    return createPortal(
      <div ref={root} id="print-direct" aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: `${mm}mm`, background: "#fff", color: "#000" }}>
        <style>{`#print-direct [data-paper], #print-direct [data-paper] * { font-family: ${text ? "'Courier New', monospace" : PRINT_FONT} !important; ${text ? `font-size: ${((mm * 96) / 25.4 / cols / 0.6001).toFixed(3)}px !important; letter-spacing: 0 !important;` : ""} }${text ? " #print-direct [data-paper] > * { padding: 0 !important; width: 100% !important; }" : ""}`}</style>
        <div data-paper>{job.node}</div>
      </div>,
      document.body,
    );
  }
  const copies = roll && device.printer ? printer.copies : 1;
  return createPortal(
    <div id="print-root">
      <style>{`@page { size: ${job.page}; margin: ${job.margin}; }`}</style>
      {Array.from({ length: copies }, (_, i) => <div key={i} style={i < copies - 1 ? { breakAfter: "page" } : undefined}>{job.node}</div>)}
    </div>,
    document.body,
  );
}
