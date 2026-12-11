// Send ESC/POS bytes to a printer over WebUSB, Web Serial or Web Bluetooth (docs/phase-G §4).
// Real browser APIs; typed loosely because the DOM lib doesn't ship them.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrinterConnection } from "../data/shop/types";

/** Common BLE printer service/characteristic (most 58 mm "POS-58" and Xprinter BLE models). */
const BLE_SERVICE = 0x18f0, BLE_CHAR = 0x2af1;

/** Split into fixed-size chunks (BLE writes are limited to 512 bytes; many printers prefer ≤ 180). */
export function chunk(bytes: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, Math.min(bytes.length, i + size)));
  return out;
}

export async function sendBytes(conn: Exclude<PrinterConnection, "dialog" | "agent">, bytes: Uint8Array): Promise<void> {
  const nav = navigator as any;
  if (conn === "usb") {
    const dev = await nav.usb.requestDevice({ filters: [] });
    await dev.open();
    if (dev.configuration === null) await dev.selectConfiguration(1);
    const iface = dev.configuration.interfaces.find((i: any) => i.alternate.endpoints.some((e: any) => e.direction === "out"));
    if (!iface) throw new Error("This USB device has no output endpoint");
    await dev.claimInterface(iface.interfaceNumber);
    const ep = iface.alternate.endpoints.find((e: any) => e.direction === "out");
    for (const c of chunk(bytes, 4096)) await dev.transferOut(ep.endpointNumber, c);
    await dev.close();
    return;
  }
  if (conn === "serial") {
    const port = await nav.serial.requestPort();
    await port.open({ baudRate: 9600 });
    const w = port.writable.getWriter();
    try { await w.write(bytes); } finally { w.releaseLock(); await port.close(); }
    return;
  }
  const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [BLE_SERVICE] });
  const server = await device.gatt.connect();
  const ch = await (await server.getPrimaryService(BLE_SERVICE)).getCharacteristic(BLE_CHAR);
  for (const c of chunk(bytes, 180)) await ch.writeValueWithoutResponse(c);
  server.disconnect();
}
