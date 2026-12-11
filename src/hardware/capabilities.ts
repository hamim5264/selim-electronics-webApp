// What this browser can do for direct printing (docs/phase-G §3 printers). WebUSB / Web Serial / Web Bluetooth
// exist only in Chromium browsers (Chrome, Edge, Opera, Android Chrome); Safari and Firefox fall back to the print dialog.
import type { PrinterConnection } from "../data/shop/types";

export type Capabilities = Record<PrinterConnection, boolean> & { secure: boolean };

export function capabilities(nav: object = typeof navigator === "undefined" ? {} : navigator, secure = typeof window === "undefined" ? true : window.isSecureContext): Capabilities {
  return {
    dialog: true,
    usb: secure && "usb" in nav,
    serial: secure && "serial" in nav,
    bluetooth: secure && "bluetooth" in nav,
    // the local print agent (a small helper app) is a future decision (§9); shown as unavailable
    agent: false,
    secure,
  };
}

export function capabilityNote(c: Capabilities, wanted: PrinterConnection): string | null {
  if (c[wanted]) return null;
  if (wanted === "agent") return "The local print agent isn't available yet. Use the print dialog for now.";
  if (!c.secure) return "Direct printing needs a secure (https) page.";
  return "Direct printing needs Chrome or Edge. Other browsers can use the print dialog.";
}
