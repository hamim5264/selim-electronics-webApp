// What is plugged into this computer, tablet or handheld: kept in this browser only, because every counter has its own
// printer and scanner. The shop's printer profiles (Settings → Printers) say what a counter starts with.
import { useSyncExternalStore } from "react";
import type { PrinterProfile } from "../data/shop/types";

/** rawbt: the RawBT app on an Android POS machine, which reaches its built-in printer */
export type DeviceConnection = "dialog" | "usb" | "serial" | "bluetooth" | "rawbt";
export type DevicePrinter = { connection: DeviceConnection; paper: 58 | 80; bangla: "raster" | "text"; autoCut: boolean; drawerKick: boolean; copies: number; baud: number };
export type DeviceLabels = { connection: DeviceConnection; language: "tspl" | "zpl"; baud: number };
export type ScannerSetup = { endKey: "Enter" | "Tab" | "none"; gapMs: number; prefix: string; suffix: string; beep: boolean };
/** which USB or serial device the browser may open again by itself */
export type Paired = { name: string; vendorId?: number; productId?: number; serialNumber?: string };
export type Slot = "receipt" | "label";
export type Device = { printer: DevicePrinter | null; autoPrint: boolean; labels: DeviceLabels; scanner: ScannerSetup; paired: Partial<Record<Slot, Paired>> };

const KEY = "devengine_device_v1";
export const BAUDS = [9600, 19200, 38400, 57600, 115200];
export const PLAIN_DEVICE: Device = {
  printer: null, autoPrint: false, labels: { connection: "dialog", language: "tspl", baud: 9600 },
  scanner: { endKey: "Enter", gapMs: 50, prefix: "", suffix: "", beep: false }, paired: {},
};
/** Saved by an older version, or edited by hand: what is missing comes from the plain one. */
export function readDevice(raw: string | null): Device {
  try {
    const d = JSON.parse(raw ?? "null") as Partial<Device> | null;
    if (!d || typeof d !== "object") return PLAIN_DEVICE;
    return { ...PLAIN_DEVICE, ...d, labels: { ...PLAIN_DEVICE.labels, ...d.labels }, scanner: { ...PLAIN_DEVICE.scanner, ...d.scanner }, paired: { ...d.paired } };
  } catch {
    return PLAIN_DEVICE;
  }
}
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let device = readDevice(stored());
const listeners = new Set<() => void>();
export const getDevice = () => device;
export function setDevice(change: Partial<Device>) {
  device = { ...device, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(device)); } catch { /* private window: until it closes */ }
  listeners.forEach(l => l());
}
if (typeof window !== "undefined") window.addEventListener("storage", e => { if (e.key === KEY) { device = readDevice(e.newValue); listeners.forEach(l => l()); } });
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
export const useDevice = (): Device => useSyncExternalStore(subscribe, getDevice);

// ── the counter this device is ──
/** without a branch: the counter this device was last used as */
const registerKey = (tenantId: string, branchId?: string) => ["devengine_register", tenantId, branchId].filter(Boolean).join("_");
export const savedRegister = (tenantId: string, branchId?: string) => { try { return localStorage.getItem(registerKey(tenantId, branchId)); } catch { return null; } };
export function saveRegister(tenantId: string, branchId: string, registerId: string) {
  try { localStorage.setItem(registerKey(tenantId, branchId), registerId); localStorage.setItem(registerKey(tenantId), registerId); } catch { /* private window */ }
}

/** The receipt printer here: set on this device, else the shop's profile for this counter, else the print window. */
export function receiptPrinter(d: Pick<Device, "printer">, profiles: PrinterProfile[], registerId: string | null): DevicePrinter {
  if (d.printer) return d.printer;
  const p = profiles.find(x => registerId && x.registerId === registerId) ?? profiles.find(x => !x.registerId);
  if (!p) return { connection: "dialog", paper: 80, bangla: "raster", autoCut: true, drawerKick: false, copies: 1, baud: 9600 };
  return { connection: p.connection === "agent" ? "dialog" : p.connection, paper: p.paper, bangla: p.bangla, autoCut: p.autoCut, drawerKick: p.drawerKick, copies: p.copies, baud: 9600 };
}
