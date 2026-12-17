// Send bytes to a printer over WebUSB, Web Serial, Web Bluetooth, or the RawBT app on Android (docs/phase-G §4).
// A printer is chosen once (pair); the browser then opens it again by itself, so a sale can print without a question.
// Real browser APIs; typed loosely because the DOM lib doesn't ship them.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDevice, setDevice, type DeviceConnection, type Paired, type Slot } from "./device";

export type DirectConnection = Exclude<DeviceConnection, "dialog">;
/** not_paired: nobody chose the printer on this device yet · busy: another program holds it · failed: it didn't answer */
export class PrinterError extends Error {
  constructor(readonly code: "not_paired" | "busy" | "failed" | "unsupported", message: string) { super(message); }
}

/** Service and characteristic pairs the common BLE receipt printers use; others are found by looking for one that can be written. */
const BLE_SERVICES = [0x18f0, 0xff00, 0xffe0, 0xfee7, "49535343-fe7d-4ae5-8fa9-9fafd205e455", "e7810a71-73ae-499d-8c15-faa9aef0c3f2"];

/** Split into fixed-size chunks (BLE writes are limited to 512 bytes; many printers prefer ≤ 180). */
export function chunk(bytes: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, Math.min(bytes.length, i + size)));
  return out;
}
/** Is this the device that was chosen? A serial number, when both have one, decides between two of the same model. */
export const samePrinter = (a: Paired | undefined, b: Paired) =>
  !!a && a.vendorId === b.vendorId && a.productId === b.productId && (!a.serialNumber || !b.serialNumber || a.serialNumber === b.serialNumber);

const nav = () => navigator as any;
const usbInfo = (d: any): Paired => ({ name: [d.manufacturerName, d.productName].filter(Boolean).join(" ") || "USB", vendorId: d.vendorId, productId: d.productId, serialNumber: d.serialNumber || undefined });
const serialInfo = (p: any): Paired => { const i = p.getInfo?.() ?? {}; return { name: i.usbVendorId ? `COM · ${i.usbVendorId.toString(16)}:${i.usbProductId?.toString(16)}` : "COM", vendorId: i.usbVendorId, productId: i.usbProductId }; };
/** Bluetooth gives no list of known printers in most browsers: it stays open until the page is closed. */
const ble: Partial<Record<Slot, any>> = {};

/** The browser's own list of devices to choose from. Must come straight from a click. */
export async function pair(slot: Slot, conn: DirectConnection): Promise<void> {
  let info: Paired;
  if (conn === "usb") info = usbInfo(await nav().usb.requestDevice({ filters: [] }));
  else if (conn === "serial") info = serialInfo(await nav().serial.requestPort());
  else if (conn === "bluetooth") { ble[slot] = await nav().bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES }); info = { name: ble[slot].name || "Bluetooth" }; }
  else info = { name: "RawBT" };
  setDevice({ paired: { ...getDevice().paired, [slot]: info } });
}
export function unpair(slot: Slot) {
  ble[slot]?.gatt?.disconnect();
  delete ble[slot];
  const { [slot]: _, ...paired } = getDevice().paired;
  setDevice({ paired });
}
const notPaired = () => new PrinterError("not_paired", "No printer is connected to this device yet");

async function known(slot: Slot, conn: "usb" | "serial"): Promise<any> {
  const want = getDevice().paired[slot], list: any[] = conn === "usb" ? await nav().usb.getDevices() : await nav().serial.getPorts();
  const hit = list.find(d => samePrinter(want, conn === "usb" ? usbInfo(d) : serialInfo(d)));
  if (!hit) throw want && list.length === 0 ? new PrinterError("failed", "The printer isn't plugged in, or is switched off") : notPaired();
  return hit;
}

async function usb(slot: Slot, bytes: Uint8Array) {
  const dev = await known(slot, "usb");
  await dev.open();
  try {
    if (dev.configuration === null) await dev.selectConfiguration(1);
    const out = (i: any) => i.alternate.endpoints.some((e: any) => e.direction === "out");
    const list: any[] = dev.configuration.interfaces;
    const iface = list.find(i => i.alternate.interfaceClass === 7 && out(i)) ?? list.find(out); // 7: a printer
    if (!iface) throw new PrinterError("unsupported", "This USB device is not a printer");
    await dev.claimInterface(iface.interfaceNumber);
    const ep = iface.alternate.endpoints.find((e: any) => e.direction === "out");
    for (const c of chunk(bytes, 4096)) {
      const r = await dev.transferOut(ep.endpointNumber, c);
      if (r.status && r.status !== "ok") throw new PrinterError("failed", "The printer stopped. Check the paper and the cover.");
    }
  } finally { await dev.close().catch(() => undefined); }
}
async function serial(slot: Slot, bytes: Uint8Array, baud: number) {
  const port = await known(slot, "serial");
  await port.open({ baudRate: baud });
  const w = port.writable.getWriter();
  try { await w.write(bytes); } finally { w.releaseLock(); await port.close(); }
}
async function bluetooth(slot: Slot, bytes: Uint8Array) {
  const device = ble[slot];
  if (!device) throw notPaired();
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  let ch: any;
  for (const s of await server.getPrimaryServices()) {
    ch = (await s.getCharacteristics()).find((c: any) => c.properties.writeWithoutResponse || c.properties.write);
    if (ch) break;
  }
  if (!ch) throw new PrinterError("unsupported", "This Bluetooth device is not a printer we can write to");
  for (const c of chunk(bytes, 180)) await (ch.properties.writeWithoutResponse ? ch.writeValueWithoutResponse(c) : ch.writeValueWithResponse(c));
}
/** Chrome on Android hands the link to the app, which opens it as rawbt:base64,… */
export function rawbtLink(bytes: Uint8Array): string {
  let s = "";
  for (const c of chunk(bytes, 8192)) s += String.fromCharCode(...c);
  return `intent:base64,${btoa(s)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}

let line: Promise<unknown> = Promise.resolve();
/** One job at a time, in the order they were asked for. */
export function sendBytes(slot: Slot, conn: DirectConnection, bytes: Uint8Array, baud = 9600): Promise<void> {
  const job = line.catch(() => undefined).then(async () => {
    try {
      if (conn === "usb") await usb(slot, bytes);
      else if (conn === "serial") await serial(slot, bytes, baud);
      else if (conn === "bluetooth") await bluetooth(slot, bytes);
      else window.location.href = rawbtLink(bytes);
    } catch (e) {
      if (e instanceof PrinterError) throw e;
      const name = e instanceof DOMException ? e.name : "";
      // Windows gives a printer with a driver to the driver, and a COM port to one program at a time
      if (name === "SecurityError" || name === "InvalidStateError" || (name === "NetworkError" && conn !== "bluetooth")) throw new PrinterError("busy", "Another program is using this printer");
      throw new PrinterError("failed", "The printer didn't answer");
    }
  });
  line = job;
  return job;
}
