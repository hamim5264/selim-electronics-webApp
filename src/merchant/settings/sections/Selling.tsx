// Settings: receipt template (live preview), printer profiles (test print), labels, barcodes and scale (docs/phase-G §3).
import { useMemo, useState } from "react";
import { saveReceiptTx, saveSettingsTx } from "../../../data/shop/config";
import { uid } from "../../../data/shop/base";
import { parseScaleBarcode } from "../../../data/shop/posMath";
import { useShop } from "../../../data/shop/store";
import type { PrinterConnection, PrinterProfile, Sale, ShopSettings } from "../../../data/shop/types";
import { useEntitlement } from "../../../entitlements";
import { capabilities, capabilityNote } from "../../../hardware/capabilities";
import { EscPos, dotsFor, testPage } from "../../../hardware/escpos";
import { sendBytes } from "../../../hardware/printing";
import { textToBitmap } from "../../../hardware/raster";
import { internalBarcode, tsplLabel, zplLabel } from "../../../hardware/tspl";
import { useLocale } from "../../../i18n";
import { toAsciiDigits } from "../../../i18n/format";
import { mockNow } from "../../../data/mock/store";
import Button, { IconButton } from "../../../ui/Button";
import Icon from "../../../ui/Icon";
import { StatusBadge } from "../../../ui/Display";
import { Select, StickySaveBar, TextInput, Toggle } from "../../../ui/Form";
import { Dialog } from "../../../ui/Sheet";
import { useConfirm } from "../../../ui/Confirm";
import { useToast } from "../../../ui/Toast";
import { Card, PlanNote, Textarea, printNode } from "../../kit";
import { ReceiptView } from "../../sales/Receipt";
import { useSectionForm } from "..";

// ── receipts ─────────────────────────────────────────────────────────────────────
type RForm = { receipt: ShopSettings["receipt"]; extra: ShopSettings["receiptX"] };
export function ReceiptsSection() {
  const { tr } = useLocale();
  const { can, tenant } = useEntitlement();
  const db = useShop(d => d);
  const f = useSectionForm<RForm>("receipts", s => ({ receipt: s.receipt, extra: s.receiptX }));
  const { value: v, setValue: setV } = f;
  const R = v.receipt, X = v.extra;
  const setR = (p: Partial<RForm["receipt"]>) => setV({ ...v, receipt: { ...R, ...p } });
  const setX = (p: Partial<RForm["extra"]>) => setV({ ...v, extra: { ...X, ...p } });
  const sample = useMemo<Sale | undefined>(() => { const s = db.sales.find(x => x.status === "completed"); return s ? { ...s, receiptVersion: undefined } : undefined; }, [db.sales]);
  const previewSettings: ShopSettings = { ...db.settings, receipt: { ...R, width: X.paper === "a4" ? 80 : X.paper }, receiptX: X, receiptVersions: [] };
  const branchName = tenant.branches.find(b => b.id === sample?.branchId)?.nameEn ?? "";
  const tooLong = R.footer.length > 300 || X.footerBn.length > 300;
  const save = () => { if (tooLong) return; f.save((d, x, base, c) => saveReceiptTx(d, x.receipt, x.extra, base, c), tr("Saved. New sales use this template; past receipts keep theirs.", "সেভ হয়েছে। নতুন বিক্রিতে এই টেমপ্লেট; আগের রসিদ আগের মতোই থাকবে।")); };
  return (
    <fieldset disabled={!f.writable} className="grid gap-4 xl:grid-cols-[1fr_auto]">
      <div className="min-w-0 space-y-4">
        <Card title={tr("Paper and language", "কাগজ ও ভাষা")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={tr("Paper", "কাগজ")} value={String(X.paper)} onChange={x => setX({ paper: x === "a4" ? "a4" : (Number(x) as 58 | 80) })} options={[{ value: "58", label: "58 mm" }, { value: "80", label: "80 mm" }, { value: "a4", label: tr("A4 (tax invoice)", "A4 (কর চালান)") }]} />
            <Select label={tr("Receipt language", "রসিদের ভাষা")} value={R.lang} onChange={x => setR({ lang: x as RForm["receipt"]["lang"] })} options={[{ value: "en", label: "English" }, { value: "bn", label: "বাংলা" }, { value: "both", label: tr("Both", "দুটোই") }]} />
            <Select label={tr("Digits", "অঙ্ক")} value={X.digits} onChange={x => setX({ digits: x as "en" | "bn" })} options={[{ value: "en", label: "123" }, { value: "bn", label: "১২৩" }]} />
          </div>
        </Card>
        <Card title={tr("What it shows", "যা দেখাবে")}>
          <div className="divide-y divide-neutral-100">
            <Toggle checked={X.showLogo} onChange={x => setX({ showLogo: x })} label={tr("Shop logo", "দোকানের লোগো")} description={db.settings.logo ? undefined : tr("Upload a logo in Business profile", "ব্যবসার তথ্যে লোগো দিন")} />
            <Toggle checked={R.showVatBreakdown} onChange={x => setR({ showVatBreakdown: x })} label={tr("VAT breakdown", "ভ্যাটের হিসাব")} />
            <Toggle checked={X.showBin} onChange={x => setX({ showBin: x })} label={tr("BIN", "BIN")} />
            <Toggle checked={X.mushak63} onChange={x => setX({ mushak63: x })} label={tr("Mushak-6.3 layout", "মূসক-৬.৩ লেআউট")} description={tr("For VAT-registered shops", "ভ্যাট নিবন্ধিত দোকানের জন্য")} />
            <Toggle checked={X.qr} onChange={x => setX({ qr: x })} label={tr("Link to the online invoice", "অনলাইন চালানের লিংক")} />
          </div>
        </Card>
        <Card title={tr("Text", "লেখা")}>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Header (English)", "হেডার (ইংরেজি)")} value={X.header} onChange={e => setX({ header: e.target.value })} placeholder={tr("Genuine products, warranty", "আসল পণ্য, ওয়ারেন্টি")} />
              <TextInput label={tr("Header (Bangla)", "হেডার (বাংলা)")} value={X.headerBn} onChange={e => setX({ headerBn: e.target.value })} />
            </div>
            <Textarea label={tr("Footer (English)", "ফুটার (ইংরেজি)")} value={R.footer} onChange={x => setR({ footer: x })} hint={`${R.footer.length}/300`} />
            <Textarea label={tr("Footer (Bangla)", "ফুটার (বাংলা)")} value={X.footerBn} onChange={x => setX({ footerBn: x })} hint={`${X.footerBn.length}/300`} />
            <TextInput label={tr("Return policy", "ফেরতের নিয়ম")} value={X.returnPolicy} onChange={e => setX({ returnPolicy: e.target.value })} />
            {tooLong && <p role="alert" className="text-[12.5px] font-medium text-red-600">{tr("Keep each footer under 300 characters", "প্রতিটি ফুটার ৩০০ অক্ষরের কম রাখুন")}</p>}
          </div>
        </Card>
        <p className="text-[12.5px] text-neutral-500">{tr(`Template version ${X.version}. Saving makes a new version: receipts already issued keep the template they were printed with.`, `টেমপ্লেট ভার্সন ${X.version}। সেভ করলে নতুন ভার্সন হবে: আগের রসিদ আগের টেমপ্লেটেই থাকবে।`)}</p>
      </div>
      <div className="xl:sticky xl:top-4 xl:self-start">
        <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[12.5px] font-semibold text-neutral-700">{tr("Preview", "প্রিভিউ")}</span>
          {sample && <Button size="sm" variant="secondary" icon="printer" onClick={() => printNode(<ReceiptView sale={sample} db={db} settings={previewSettings} branchName={branchName} cashier="Preview" branded={!can("branding.remove_devengine")} />, `${previewSettings.receipt.width}mm auto`)}>{tr("Print preview", "প্রিভিউ প্রিন্ট")}</Button>}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-neutral-100 p-3">
          {sample ? <div className="mx-auto w-fit shadow-sm"><ReceiptView sale={sample} db={db} settings={previewSettings} branchName={branchName} cashier="Preview" branded={!can("branding.remove_devengine")} /></div>
            : <p className="p-6 text-center text-[13px] text-neutral-500">{tr("Make a sale to see a preview.", "প্রিভিউ দেখতে একটি বিক্রি করুন।")}</p>}
        </div>
      </div>
      <StickySaveBar dirty={f.dirty} onSave={save} onDiscard={f.discard} />
    </fieldset>
  );
}

// ── printers ─────────────────────────────────────────────────────────────────────
const CONN: Record<PrinterConnection, [string, string]> = {
  dialog: ["Browser print dialog", "ব্রাউজারের প্রিন্ট ডায়ালগ"], usb: ["USB (WebUSB)", "USB (WebUSB)"], serial: ["Serial (Web Serial)", "সিরিয়াল (Web Serial)"],
  bluetooth: ["Bluetooth (Web Bluetooth)", "ব্লুটুথ (Web Bluetooth)"], agent: ["Local print agent", "লোকাল প্রিন্ট এজেন্ট"],
};
export function PrintersSection() {
  const { tr, bn } = useLocale();
  const { tenant } = useEntitlement();
  const toast = useToast();
  const confirm = useConfirm();
  const db = useShop(d => d);
  const f = useSectionForm<PrinterProfile[]>("printers", s => s.printers);
  const caps = useMemo(() => capabilities(), []);
  const [edit, setEdit] = useState<PrinterProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const directOk = caps.usb || caps.serial || caps.bluetooth;
  const saveProfile = () => {
    if (!edit) return;
    if (!edit.name.trim()) { toast(tr("Name the printer", "প্রিন্টারের নাম দিন"), "error"); return; }
    if (edit.copies < 1 || edit.copies > 5) { toast(tr("Copies must be 1 to 5", "কপি ১ থেকে ৫"), "error"); return; }
    const list = f.value.some(p => p.id === edit.id) ? f.value.map(p => (p.id === edit.id ? edit : p)) : [...f.value, edit];
    f.setValue(list); setEdit(null);
  };
  const testPrint = async (p: PrinterProfile) => {
    setBusy(p.id);
    try {
      if (p.connection === "dialog") {
        printNode(
          <div className="bg-white p-3 font-mono text-black" style={{ width: `${p.paper}mm`, fontSize: p.paper === 58 ? "10px" : "12px" }}>
            <div className="text-center font-bold">{db.settings.nameEn}</div><div className="text-center">{db.settings.nameBn}</div>
            <div className="my-1 border-t border-dashed border-black" />
            <div>Printer: {p.name}</div><div>Paper: {p.paper} mm</div><div>Bangla: বাংলা লেখা ঠিক আছে</div>
            <div className="my-1 border-t border-dashed border-black" /><div className="text-center">If you can read this, it works.</div>
          </div>, `${p.paper}mm auto`);
      } else {
        const note = capabilityNote(caps, p.connection);
        if (note) throw new Error(note);
        const head = new EscPos().init();
        // Bangla has no printer font: it goes as a raster image (GS v 0)
        if (p.bangla === "raster") head.raster(textToBitmap([{ text: db.settings.nameBn || db.settings.nameEn, bold: true, size: 30, align: "center" }, { text: "বাংলা লেখা ঠিক আছে", align: "center" }], dotsFor(p.paper)));
        const body = testPage({ shop: db.settings.nameEn, paper: p.paper, autoCut: p.autoCut, drawerKick: p.drawerKick, at: mockNow() });
        const bytes = new Uint8Array([...head.bytes(), ...body]);
        for (let i = 0; i < p.copies; i++) await sendBytes(p.connection as "usb" | "serial" | "bluetooth", bytes);
        toast(tr("Test page sent", "টেস্ট পেজ পাঠানো হয়েছে"));
      }
    } catch (e) {
      toast(e instanceof Error && e.name === "NotFoundError" ? tr("No printer chosen", "কোনো প্রিন্টার বাছা হয়নি") : e instanceof Error ? e.message : tr("Couldn't reach the printer", "প্রিন্টারে পৌঁছানো যায়নি"), "error");
    } finally { setBusy(null); }
  };
  const remove = async (p: PrinterProfile) => {
    if (!(await confirm({ title: tr(`Remove ${p.name}?`, `${p.name} সরাবেন?`), body: tr("Registers linked to it fall back to the print dialog.", "এর সাথে যুক্ত কাউন্টার প্রিন্ট ডায়ালগ ব্যবহার করবে।"), confirmLabel: tr("Remove", "সরান"), tone: "danger" }))) return;
    f.setValue(f.value.filter(x => x.id !== p.id));
  };
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      {!directOk && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-[13px] text-neutral-800">
          <Icon2 /> <span>{tr("Direct printing needs Chrome or Edge on a computer or Android. This browser can still print through the print dialog.", "সরাসরি প্রিন্টের জন্য কম্পিউটার বা অ্যান্ড্রয়েডে Chrome বা Edge লাগবে। এই ব্রাউজারে প্রিন্ট ডায়ালগ দিয়ে প্রিন্ট করা যাবে।")}</span>
        </div>
      )}
      <Card title={tr("Printer profiles", "প্রিন্টার প্রোফাইল")} subtitle={tr("One per register or device.", "প্রতি কাউন্টার বা ডিভাইসে একটি।")} pad={false}
        actions={f.writable && <Button size="sm" icon="plus" onClick={() => setEdit({ id: uid("prn"), name: "", registerId: null, connection: directOk ? "usb" : "dialog", paper: 80, bangla: "raster", autoCut: true, drawerKick: true, copies: 1 })}>{tr("Add printer", "প্রিন্টার যোগ")}</Button>}>
        {f.value.length === 0 && <p className="p-6 text-center text-[13px] text-neutral-500">{tr("No printers yet. Receipts print through the browser dialog.", "এখনো প্রিন্টার নেই। রসিদ ব্রাউজার ডায়ালগে প্রিন্ট হবে।")}</p>}
        <ul className="divide-y divide-neutral-100">
          {f.value.map(p => {
            const note = capabilityNote(caps, p.connection);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">{p.name}{note && <StatusBadge tone="neutral">{tr("Not available here", "এখানে চলবে না")}</StatusBadge>}</div>
                  <div className="text-[12.5px] text-neutral-500">{bn ? CONN[p.connection][1] : CONN[p.connection][0]} · {p.paper} mm · {tenant.registers.find(r => r.id === p.registerId)?.name ?? tr("Any register", "যেকোনো কাউন্টার")}{p.drawerKick ? ` · ${tr("opens drawer", "ড্রয়ার খোলে")}` : ""}</div>
                </div>
                <Button size="sm" variant="secondary" icon="printer" loading={busy === p.id} disabled={false} onClick={() => testPrint(p)}>{tr("Test print", "টেস্ট প্রিন্ট")}</Button>
                {f.writable && <><IconButton icon="sliders" label={tr("Edit", "এডিট")} onClick={() => setEdit(p)} /><IconButton icon="trash" label={tr("Remove", "সরান")} onClick={() => remove(p)} /></>}
              </li>
            );
          })}
        </ul>
      </Card>
      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={tr("Printer profile", "প্রিন্টার প্রোফাইল")}
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>{tr("Cancel", "বাতিল")}</Button><Button onClick={saveProfile}>{tr("Done", "ঠিক আছে")}</Button></>}>
          <div className="space-y-3">
            <TextInput label={tr("Name", "নাম")} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="Xprinter XP-58" />
            <Select label={tr("Register", "কাউন্টার")} value={edit.registerId ?? ""} onChange={x => setEdit({ ...edit, registerId: x || null })} options={[{ value: "", label: tr("Any register", "যেকোনো কাউন্টার") }, ...tenant.registers.map(r => ({ value: r.id, label: r.name }))]} />
            <Select label={tr("Connection", "সংযোগ")} value={edit.connection} onChange={x => setEdit({ ...edit, connection: x as PrinterConnection })} options={(Object.keys(CONN) as PrinterConnection[]).map(k => ({ value: k, label: `${bn ? CONN[k][1] : CONN[k][0]}${caps[k] ? "" : ` (${tr("not in this browser", "এই ব্রাউজারে নেই")})`}` }))} />
            {capabilityNote(caps, edit.connection) && <p className="text-[12.5px] text-neutral-600">{capabilityNote(caps, edit.connection)}</p>}
            <div className="grid gap-3 sm:grid-cols-3">
              <Select label={tr("Paper", "কাগজ")} value={String(edit.paper)} onChange={x => setEdit({ ...edit, paper: Number(x) as 58 | 80 })} options={[{ value: "58", label: "58 mm" }, { value: "80", label: "80 mm" }]} />
              <Select label={tr("Bangla", "বাংলা")} value={edit.bangla} onChange={x => setEdit({ ...edit, bangla: x as "raster" | "text" })} options={[{ value: "raster", label: tr("Image (prints Bangla)", "ছবি (বাংলা প্রিন্ট হয়)") }, { value: "text", label: tr("Text only (English, faster)", "শুধু লেখা (ইংরেজি, দ্রুত)") }]} />
              <TextInput label={tr("Copies", "কপি")} inputMode="numeric" value={String(edit.copies)} onChange={e => setEdit({ ...edit, copies: Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || 1 })} />
            </div>
            <Toggle checked={edit.autoCut} onChange={x => setEdit({ ...edit, autoCut: x })} label={tr("Cut the paper after printing", "প্রিন্টের পর কাগজ কাটবে")} />
            <Toggle checked={edit.drawerKick} onChange={x => setEdit({ ...edit, drawerKick: x })} label={tr("Open the cash drawer on cash sales", "ক্যাশ বিক্রিতে ড্রয়ার খুলবে")} />
          </div>
        </Dialog>
      )}
      <StickySaveBar dirty={f.dirty} onSave={() => f.save((d, x, base, c) => saveSettingsTx(d, "printers", { printers: x }, base, c))} onDiscard={f.discard} />
    </fieldset>
  );
}
const Icon2 = () => <Icon name="info" size={17} className="mt-0.5 shrink-0" />;

// ── labels ───────────────────────────────────────────────────────────────────────
export function LabelsSection() {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const product = useShop(d => d.products.find(p => p.barcode && !p.archivedAt && p.kind !== "variant_parent"));
  const shop = useShop(d => d.settings.nameEn);
  const f = useSectionForm<ShopSettings["labels"]>("labels", s => s.labels);
  const { value: v, setValue: setV } = f;
  if (!can("catalog.labels")) return <PlanNote>{tr("Barcode labels need a higher plan", "বারকোড লেবেলের জন্য বড় প্ল্যান লাগবে")}</PlanNote>;
  const item = { name: product?.nameEn ?? "Sample product", price: `Tk ${((product?.price ?? 12500) / 100).toLocaleString("en-IN")}`, sku: product?.sku, barcode: product?.barcode ?? "8901234567890", shop, mrp: product?.mrp ? `Tk ${(product.mrp / 100).toLocaleString("en-IN")}` : undefined };
  const shown = { ...item, sku: v.fields.sku ? item.sku : undefined, barcode: v.fields.barcode ? item.barcode : undefined, shop: v.fields.shop ? item.shop : undefined, mrp: v.fields.mrp ? item.mrp : undefined };
  const size = v.size === "a4_65" ? "38x25" : v.size;
  const code = v.language === "zpl" ? zplLabel(shown, size, { barcode: v.barcode }) : tsplLabel(shown, size, { barcode: v.barcode });
  const FIELDS: [keyof typeof v.fields, string, string][] = [["name", "Name", "নাম"], ["price", "Price", "দাম"], ["mrp", "MRP", "MRP"], ["sku", "SKU", "SKU"], ["barcode", "Barcode", "বারকোড"], ["shop", "Shop name", "দোকানের নাম"]];
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Label", "লেবেল")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Select label={tr("Size", "সাইজ")} value={v.size} onChange={x => setV({ ...v, size: x as typeof v.size })} options={[{ value: "38x25", label: "38 × 25 mm" }, { value: "50x25", label: "50 × 25 mm" }, { value: "50x30", label: "50 × 30 mm" }, { value: "a4_65", label: tr("A4 sheet, 65 per page", "A4 শিট, পাতায় ৬৫টি") }]} />
          <Select label={tr("Barcode type", "বারকোডের ধরন")} value={v.barcode} onChange={x => setV({ ...v, barcode: x as "code128" | "ean13" })} options={[{ value: "code128", label: "Code 128" }, { value: "ean13", label: "EAN-13" }]} />
          <Select label={tr("Printer language", "প্রিন্টারের ভাষা")} value={v.language} onChange={x => setV({ ...v, language: x as typeof v.language })} options={[{ value: "browser", label: tr("Browser print", "ব্রাউজার প্রিন্ট") }, { value: "tspl", label: "TSPL (TSC, Xprinter)" }, { value: "zpl", label: "ZPL (Zebra)" }]} />
        </div>
        <fieldset className="mt-4">
          <legend className="mb-2 text-[12.5px] font-semibold text-neutral-800">{tr("Fields", "যা থাকবে")}</legend>
          <div className="flex flex-wrap gap-2">
            {FIELDS.map(([k, en, bnL]) => (
              <label key={k} className={`flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px] font-medium ${v.fields[k] ? "border-black bg-black text-white" : "border-neutral-200"}`}>
                <input type="checkbox" className="sr-only" checked={v.fields[k]} onChange={e => setV({ ...v, fields: { ...v.fields, [k]: e.target.checked } })} />{tr(en, bnL)}
              </label>
            ))}
          </div>
        </fieldset>
      </Card>
      <Card title={tr("Preview", "প্রিভিউ")}>
        <div className="flex flex-wrap items-start gap-6">
          <div className="rounded-md border border-neutral-400 bg-white p-2 font-mono text-black" style={{ width: `${Number(size.split("x")[0]) * 3.2}px`, minHeight: `${Number(size.split("x")[1]) * 3.2}px`, fontSize: "10px" }}>
            {shown.shop && <div className="truncate text-[8px]">{shown.shop}</div>}
            {v.fields.name && <div className="truncate font-semibold">{shown.name}</div>}
            {shown.barcode && <div className="my-1 h-7 bg-[repeating-linear-gradient(90deg,#000_0_2px,transparent_2px_3px,#000_3px_4px,transparent_4px_6px)]" aria-hidden />}
            {shown.barcode && <div className="text-center text-[8px]">{shown.barcode}</div>}
            <div className="flex justify-between">{v.fields.price && <b>{shown.price}</b>}{shown.mrp && <span className="text-[8px]">MRP {shown.mrp}</span>}</div>
            {shown.sku && <div className="text-[8px]">{shown.sku}</div>}
          </div>
          {v.language !== "browser" && (
            <div className="min-w-0 flex-1">
              <div className="mb-1 text-[12px] font-semibold text-neutral-600">{tr("What the printer receives", "প্রিন্টার যা পায়")}</div>
              <pre className="max-h-48 overflow-auto rounded-xl bg-neutral-950 p-3 text-[11px] leading-relaxed text-neutral-100">{code}</pre>
            </div>
          )}
        </div>
      </Card>
      <StickySaveBar dirty={f.dirty} onSave={() => f.save((d, x, base, c) => saveSettingsTx(d, "labels", { labels: x }, base, c))} onDiscard={f.discard} />
    </fieldset>
  );
}

// ── barcodes and scale ───────────────────────────────────────────────────────────
type BForm = { barcode: ShopSettings["barcode"]; scale: ShopSettings["scale"] };
export function BarcodeSection() {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const f = useSectionForm<BForm>("barcode", s => ({ barcode: s.barcode, scale: s.scale }));
  const { value: v, setValue: setV } = f;
  const [test, setTest] = useState("");
  const sc = v.scale;
  const scaleOk = /^2\d$|^2$/.test(sc.prefix);
  const prefixOk = /^\d{1,3}$/.test(v.barcode.internalPrefix);
  const next = prefixOk ? internalBarcode(v.barcode.internalPrefix, v.barcode.nextNumber) : "";
  const parsed = test ? parseScaleBarcode(toAsciiDigits(test).replace(/\D/g, ""), sc) : null;
  const sampleLen = sc.prefix.length + sc.itemDigits + sc.valueDigits + 1;
  const save = () => { if (!scaleOk || !prefixOk) return; f.save((d, x, base, c) => saveSettingsTx(d, "barcode", { barcode: x.barcode, scale: x.scale }, base, c)); };
  const num = (s: string, min: number, max: number) => Math.min(max, Math.max(min, Number(toAsciiDigits(s).replace(/\D/g, "")) || min));
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Internal barcodes", "নিজস্ব বারকোড")} subtitle={tr("For products without a printed barcode. EAN-13 with a check digit.", "যে পণ্যে ছাপা বারকোড নেই তার জন্য। চেক ডিজিটসহ EAN-13।")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextInput label={tr("Prefix", "প্রিফিক্স")} inputMode="numeric" maxLength={3} value={v.barcode.internalPrefix} onChange={e => setV({ ...v, barcode: { ...v.barcode, internalPrefix: toAsciiDigits(e.target.value).replace(/\D/g, "") } })} error={prefixOk ? undefined : tr("1 to 3 digits", "১ থেকে ৩ অঙ্ক")} hint={tr("20–29 is reserved for in-store codes", "২০–২৯ দোকানের নিজস্ব কোডের জন্য")} />
          <TextInput label={tr("Next number", "পরের নম্বর")} inputMode="numeric" value={String(v.barcode.nextNumber)} onChange={e => setV({ ...v, barcode: { ...v.barcode, nextNumber: num(e.target.value, 1, 999999999) } })} />
          <div><span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Next code", "পরের কোড")}</span><div className="flex h-11 items-center rounded-xl bg-neutral-100 px-3 font-mono text-[14px]">{next || "—"}</div></div>
        </div>
      </Card>
      <Card title={tr("Weighing-scale labels", "ওজন মেশিনের লেবেল")} subtitle={tr("How to read the barcodes your scale prints.", "ওজন মেশিনের ছাপা বারকোড কীভাবে পড়বে।")}>
        {!can("pos.scale_barcode") ? <PlanNote>{tr("Scale barcodes need a higher plan", "ওজনের বারকোডের জন্য বড় প্ল্যান লাগবে")}</PlanNote> : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInput label={tr("Prefix", "প্রিফিক্স")} inputMode="numeric" maxLength={2} value={sc.prefix} onChange={e => setV({ ...v, scale: { ...sc, prefix: toAsciiDigits(e.target.value).replace(/\D/g, "") } })} error={scaleOk ? undefined : tr("Use 2 or 20–29", "২ বা ২০–২৯ দিন")} />
              <TextInput label={tr("Item code digits", "পণ্য কোডের অঙ্ক")} inputMode="numeric" value={String(sc.itemDigits)} onChange={e => setV({ ...v, scale: { ...sc, itemDigits: num(e.target.value, 3, 6) } })} />
              <TextInput label={tr("Value digits", "মানের অঙ্ক")} inputMode="numeric" value={String(sc.valueDigits)} onChange={e => setV({ ...v, scale: { ...sc, valueDigits: num(e.target.value, 4, 6) } })} />
              <Select label={tr("The value is", "মানটি হলো")} value={sc.mode} onChange={x => setV({ ...v, scale: { ...sc, mode: x as "weight" | "price" } })} options={[{ value: "weight", label: tr("Weight (kg)", "ওজন (কেজি)") }, { value: "price", label: tr("Price (taka)", "দাম (টাকা)") }]} />
              <TextInput label={tr("Decimals", "দশমিক")} inputMode="numeric" value={String(sc.decimals ?? (sc.mode === "weight" ? 3 : 2))} onChange={e => setV({ ...v, scale: { ...sc, decimals: num(e.target.value, 0, 3) } })} />
            </div>
            <div className="rounded-xl border border-neutral-200 p-3">
              <TextInput label={tr(`Try a label (${sampleLen} digits)`, `একটি লেবেল পরখ করুন (${sampleLen} অঙ্ক)`)} inputMode="numeric" value={test} onChange={e => setTest(e.target.value)} placeholder={`${sc.prefix}${"0".repeat(sc.itemDigits - 3)}105${"0".repeat(sc.valueDigits - 4)}1250`} />
              {test && <p className="mt-2 text-[13px]" role="status">{parsed ? ("qty" in parsed ? tr(`Item ${parsed.item} · ${parsed.qty} kg`, `পণ্য ${parsed.item} · ${parsed.qty} কেজি`) : tr(`Item ${parsed.item} · Tk ${(parsed.price / 100).toFixed(2)}`, `পণ্য ${parsed.item} · ৳${(parsed.price / 100).toFixed(2)}`)) : tr("Doesn't match this format", "এই ফরম্যাটের সাথে মেলে না")}</p>}
            </div>
          </div>
        )}
      </Card>
      <StickySaveBar dirty={f.dirty} onSave={save} onDiscard={f.discard} />
    </fieldset>
  );
}
