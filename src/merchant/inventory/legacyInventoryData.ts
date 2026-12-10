// Legacy demo data still used by the phase-A Reports page (phase D rebuilds reports on the shop db).
import type { BadgeVariant } from "../../ui/legacy/primitives";

export type InvStatus = "in_stock" | "low_stock" | "out_of_stock";
export interface InvItem { id: number; name: string; sku: string; barcode: string; category: string; brand: string; stock: number; reserved: number; threshold: number; buyingPrice: number; sellingPrice: number; status: InvStatus; lastSupplier: string; }

export const invStatusMap: Record<InvStatus, { v: BadgeVariant; l: string }> = {
  in_stock: { v: "success", l: "In Stock" }, low_stock: { v: "warning", l: "Low Stock" }, out_of_stock: { v: "error", l: "Out of Stock" },
};

export const inventoryData: InvItem[] = [
  { id: 1, name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", barcode: "8901234567890", category: "Lighting", brand: "Philips", stock: 86, reserved: 4, threshold: 20, buyingPrice: 100, sellingPrice: 150, status: "in_stock", lastSupplier: "Philips Bangladesh Ltd." },
  { id: 2, name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", barcode: "8801234567891", category: "Fans", brand: "Walton", stock: 18, reserved: 2, threshold: 10, buyingPrice: 4300, sellingPrice: 4800, status: "in_stock", lastSupplier: "Walton Distributor — Dhaka" },
  { id: 3, name: "Vision Table Fan 12\"", sku: "VIS-TF-12", barcode: "8801234567892", category: "Fans", brand: "Vision", stock: 24, reserved: 1, threshold: 10, buyingPrice: 2100, sellingPrice: 2450, status: "in_stock", lastSupplier: "Vision Electronics Dist." },
  { id: 4, name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", barcode: "8801234567893", category: "Lighting", brand: "Super Star", stock: 0, reserved: 0, threshold: 10, buyingPrice: 320, sellingPrice: 380, status: "out_of_stock", lastSupplier: "Super Star Trading" },
  { id: 5, name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", barcode: "8801234567894", category: "Switches & Sockets", brand: "Walton", stock: 3, reserved: 0, threshold: 15, buyingPrice: 140, sellingPrice: 180, status: "low_stock", lastSupplier: "Walton Distributor — Dhaka" },
  { id: 6, name: "Electrical Holder B22", sku: "EH-B22-STD", barcode: "8801234567895", category: "Lighting", brand: "Standard", stock: 210, reserved: 0, threshold: 30, buyingPrice: 32, sellingPrice: 45, status: "in_stock", lastSupplier: "Butterfly Electric Co." },
  { id: 7, name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", barcode: "8801234567896", category: "Wires & Cables", brand: "Havells", stock: 45, reserved: 3, threshold: 20, buyingPrice: 520, sellingPrice: 620, status: "in_stock", lastSupplier: "Havells Bangladesh" },
  { id: 8, name: "Butterfly Socket 3 Pin", sku: "BUT-SOC-3P", barcode: "8801234567897", category: "Switches & Sockets", brand: "Butterfly", stock: 92, reserved: 0, threshold: 20, buyingPrice: 95, sellingPrice: 130, status: "in_stock", lastSupplier: "Butterfly Electric Co." },
  { id: 9, name: "Panasonic Wall Fan 16\"", sku: "PAN-WF-16", barcode: "8901234567898", category: "Fans", brand: "Panasonic", stock: 8, reserved: 0, threshold: 8, buyingPrice: 3100, sellingPrice: 3600, status: "low_stock", lastSupplier: "Walton Distributor — Dhaka" },
];
