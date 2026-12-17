// POS devices: what is plugged into this computer, tablet or handheld. Kept in this browser, so every counter has its
// own. Open to everybody who sells, because the person at the counter is the one who plugs things in.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useShop } from "../../data/shop/store";
import { mockNow } from "../../data/mock/store";
import { capabilities, capabilityNote } from "../../hardware/capabilities";
import { BAUDS, PLAIN_DEVICE, savedRegister, saveRegister, setDevice, useDevice, type DeviceConnection, type DeviceLabels, type DevicePrinter, type Slot } from "../../hardware/device";
import { pair, unpair } from "../../hardware/printing";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, Page, useMerchantNav } from "../kit";
import { openDrawer, printNode, printerText, useReceiptPrinter } from "../print";
import ScanButton from "./ScanButton";
import ScannerTest from "./ScannerTest";

const caps = capabilities();

function useConnections() {
  const { tr } = useLocale();
  const names: Record<DeviceConnection, string> = {
    dialog: tr("Print window (any printer)", "প্রিন্ট উইন্ডো (যেকোনো প্রিন্টার)"), usb: tr("USB cable", "USB তার"), serial: tr("Serial / COM port, or paired Bluetooth", "সিরিয়াল / COM পোর্ট, বা যুক্ত ব্লুটুথ"),
    bluetooth: tr("Bluetooth (low energy)", "ব্লুটুথ (BLE)"), rawbt: tr("Built-in printer of an Android POS (RawBT app)", "অ্যান্ড্রয়েড POS এর নিজস্ব প্রিন্টার (RawBT অ্যাপ)"),
  };
  return (Object.keys(names) as DeviceConnection[]).map(k => ({ value: k, label: names[k] + (caps[k] ? "" : ` (${tr("not in this browser", "এই ব্রাউজারে নেই")})`) }));
}

/** Connected or not, with the button that asks the browser for the device. */
function Pairing({ slot, connection }: { slot: Slot; connection: Exclude<DeviceConnection, "dialog"> }) {
  const { tr } = useLocale();
  const device = useDevice(), toast = useToast(), paired = device.paired[slot], [busy, setBusy] = useState(false);
  if (!caps[connection]) return <p className="text-[13px] text-neutral-600">{capabilityNote(caps, connection)}</p>;
  if (connection === "rawbt") return <p className="text-[13px] text-neutral-600">{tr("Install the RawBT app from Google Play on this machine, choose its built-in printer inside the app, then press Test print.", "এই মেশিনে Google Play থেকে RawBT অ্যাপ নিন, অ্যাপে মেশিনের প্রিন্টার বাছুন, তারপর টেস্ট প্রিন্ট চাপুন।")}</p>;
  const connect = async () => {
    setBusy(true);
    try { await pair(slot, connection); toast(tr("Printer connected", "প্রিন্টার যুক্ত হয়েছে")); } catch (e) { toast(printerText(e, tr), "error"); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-neutral-50 px-4 py-3">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${paired ? "bg-brand" : "bg-neutral-300"}`} />
      <span className="min-w-0 flex-1 text-[13.5px]">
        <span className="block truncate font-semibold text-black">{paired ? paired.name : tr("Not connected yet", "এখনো যুক্ত হয়নি")}</span>
        {connection === "bluetooth" && <span className="block text-[12px] text-neutral-500">{tr("Bluetooth has to be connected again after the page is reloaded.", "পেজ আবার খুললে ব্লুটুথ আবার যুক্ত করতে হবে।")}</span>}
      </span>
      <Button size="sm" variant={paired ? "secondary" : "primary"} loading={busy} onClick={() => void connect()}>{paired ? tr("Choose another", "অন্যটি বাছুন") : tr("Connect", "যুক্ত করুন")}</Button>
      {paired && <Button size="sm" variant="ghost" onClick={() => unpair(slot)}>{tr("Disconnect", "বিচ্ছিন্ন")}</Button>}
    </div>
  );
}

function ReceiptPrinter() {
  const { tr, date } = useLocale();
  const device = useDevice(), p = useReceiptPrinter(), connections = useConnections(), toast = useToast();
  const shop = useShop(d => d.settings);
  const set = (change: Partial<DevicePrinter>) => setDevice({ printer: { ...p, ...change } });
  const choose = (connection: DeviceConnection) => { if (connection !== p.connection) unpair("receipt"); set({ connection }); };
  const direct = p.connection !== "dialog";
  const test = () => printNode(
    <div className="receipt bg-white font-mono text-black" style={{ width: `${p.paper}mm`, padding: "3mm", fontSize: p.paper === 58 ? "9.5px" : "11px", lineHeight: 1.4 }}>
      {shop.logo && <img src={shop.logo} alt="" className="mx-auto mb-1 max-h-12 object-contain grayscale" />}
      <div className="text-center text-[1.3em] font-bold">{shop.nameEn}</div>
      {shop.nameBn && <div className="text-center">{shop.nameBn}</div>}
      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="flex justify-between"><span>Paper</span><span>{p.paper} mm</span></div>
      <div className="flex justify-between"><span>Date</span><span>{date(mockNow().toISOString())}</span></div>
      <div className="flex justify-between"><span>Total</span><b>৳1,250.00</b></div>
      <div className="text-center">বাংলা লেখা ঠিক আছে</div>
      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="text-center">If you can read this, it works.</div>
    </div>, `${p.paper}mm auto`);
  return (
    <Card title={tr("Receipt printer", "রসিদ প্রিন্টার")} subtitle={device.printer ? tr("Set up on this device", "এই ডিভাইসে সেট করা") : tr("Following the shop's printer settings", "দোকানের প্রিন্টার সেটিংস অনুযায়ী")}
      actions={device.printer && <Button size="sm" variant="ghost" onClick={() => { unpair("receipt"); setDevice({ printer: null }); }}>{tr("Use the shop's settings", "দোকানের সেটিংস নিন")}</Button>}>
      <div className="space-y-4">
        <Select label={tr("How is it connected?", "কীভাবে যুক্ত?")} value={p.connection} onChange={v => choose(v as DeviceConnection)} options={connections} />
        {direct ? <Pairing slot="receipt" connection={p.connection as Exclude<DeviceConnection, "dialog">} /> : (
          <p className="text-[12.5px] leading-relaxed text-neutral-600">{tr("Works with every printer installed on this computer, and is the right choice on Windows when the printer came with a driver. To print without the window, start Chrome with --kiosk-printing in its shortcut and make the receipt printer the default one.", "এই কম্পিউটারে ইনস্টল করা সব প্রিন্টারে চলে; Windows এ ড্রাইভারসহ প্রিন্টার হলে এটিই ঠিক। উইন্ডো ছাড়া প্রিন্ট করতে Chrome এর শর্টকাটে --kiosk-printing দিন এবং রসিদ প্রিন্টারটি ডিফল্ট করুন।")}</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={tr("Paper", "কাগজ")} value={String(p.paper)} onChange={v => set({ paper: Number(v) as 58 | 80 })} options={[{ value: "58", label: tr("58 mm (small)", "৫৮ মিমি (ছোট)") }, { value: "80", label: tr("80 mm", "৮০ মিমি") }]} />
          <Select label={tr("Copies", "কপি")} value={String(p.copies)} onChange={v => set({ copies: Number(v) })} options={[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }))} />
          {direct && <Select label={tr("Print as", "যেভাবে ছাপবে")} value={p.bangla} onChange={v => set({ bangla: v as "raster" | "text" })} options={[{ value: "raster", label: tr("Picture (Bangla and logo)", "ছবি (বাংলা ও লোগো)") }, { value: "text", label: tr("Text only (English, faster)", "শুধু লেখা (ইংরেজি, দ্রুত)") }]} />}
          {p.connection === "serial" && <Select label={tr("Speed (baud)", "গতি (baud)")} value={String(p.baud)} onChange={v => set({ baud: Number(v) })} options={BAUDS.map(b => ({ value: String(b), label: String(b) }))} />}
        </div>
        <Toggle checked={device.autoPrint} onChange={v => setDevice({ autoPrint: v })} label={tr("Print the receipt after every sale", "প্রতি বিক্রির পর রসিদ প্রিন্ট")} />
        {direct && <Toggle checked={p.autoCut} onChange={v => set({ autoCut: v })} label={tr("Cut the paper after printing", "প্রিন্টের পর কাগজ কাটবে")} />}
        <Toggle checked={direct && p.drawerKick} disabled={!direct} onChange={v => set({ drawerKick: v })} label={tr("Open the cash drawer when cash is taken or given back", "ক্যাশ নেওয়া বা ফেরতে ড্রয়ার খুলবে")}
          description={direct ? tr("The drawer's cable goes into the receipt printer.", "ড্রয়ারের তার রসিদ প্রিন্টারে লাগে।") : tr("With the print window, turn this on in the printer's own settings on this computer.", "প্রিন্ট উইন্ডোতে, এটি কম্পিউটারে প্রিন্টারের সেটিংসে চালু করুন।")} />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon="printer" onClick={test}>{tr("Test print", "টেস্ট প্রিন্ট")}</Button>
          {direct && <Button variant="secondary" onClick={() => openDrawer(p).then(() => toast(tr("Open signal sent", "খোলার সংকেত পাঠানো হয়েছে")), e => toast(printerText(e, tr), "error"))}>{tr("Open the drawer", "ড্রয়ার খুলুন")}</Button>}
        </div>
      </div>
    </Card>
  );
}

function LabelPrinter() {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  const l = useDevice().labels, connections = useConnections();
  const set = (change: Partial<DeviceLabels>) => setDevice({ labels: { ...l, ...change } });
  const direct = l.connection !== "dialog" && l.connection !== "rawbt";
  return (
    <Card title={tr("Barcode label printer", "বারকোড লেবেল প্রিন্টার")} subtitle={tr("Only if this device has one", "এই ডিভাইসে থাকলে")}>
      <div className="space-y-4">
        <Select label={tr("How is it connected?", "কীভাবে যুক্ত?")} value={l.connection} onChange={v => { unpair("label"); set({ connection: v as DeviceConnection }); }} options={connections.filter(c => c.value !== "rawbt")} />
        {direct && <Pairing slot="label" connection={l.connection as "usb" | "serial" | "bluetooth"} />}
        {direct && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={tr("Printer type", "প্রিন্টারের ধরন")} value={l.language} onChange={v => set({ language: v as "tspl" | "zpl" })} options={[{ value: "tspl", label: "TSPL (TSC, Xprinter, Gprinter)" }, { value: "zpl", label: "ZPL (Zebra)" }]} />
            {l.connection === "serial" && <Select label={tr("Speed (baud)", "গতি (baud)")} value={String(l.baud)} onChange={v => set({ baud: Number(v) })} options={BAUDS.map(b => ({ value: String(b), label: String(b) }))} />}
          </div>
        )}
        <Button variant="secondary" icon="barcode" onClick={() => go("products/labels")}>{tr("Print labels", "লেবেল প্রিন্ট")}</Button>
      </div>
    </Card>
  );
}

function Scanner() {
  const { tr } = useLocale();
  const s = useDevice().scanner;
  const set = (change: Partial<typeof s>) => setDevice({ scanner: { ...s, ...change } });
  return (
    <Card title={tr("Barcode scanner", "বারকোড স্ক্যানার")} subtitle={tr("USB, wireless, or the button on a handheld machine", "USB, ওয়্যারলেস, বা হাতে ধরা মেশিনের বোতাম")}>
      <div className="space-y-4">
        <ScannerTest />
        <Toggle checked={s.beep} onChange={v => set({ beep: v })} label={tr("Beep on this device when a code is read", "কোড পড়লে এই ডিভাইসে শব্দ হবে")} />
        <details className="rounded-2xl border border-neutral-200 px-4 py-3">
          <summary className="cursor-pointer text-[13.5px] font-semibold">{tr("Set it by hand", "নিজে সেট করুন")}</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Select label={tr("Key after every code", "প্রতি কোডের পরের বোতাম")} value={s.endKey} onChange={v => set({ endKey: v as typeof s.endKey })} options={[{ value: "Enter", label: "Enter" }, { value: "Tab", label: "Tab" }, { value: "none", label: tr("None", "কিছু না") }]} />
            <Select label={tr("Speed", "গতি")} value={String(s.gapMs)} onChange={v => set({ gapMs: Number(v) })} options={[...new Set([50, 80, 130, s.gapMs])].sort((a, b) => a - b).map(v => ({ value: String(v), label: v === 50 ? tr("Normal", "স্বাভাবিক") : v === 80 ? tr("Slow", "ধীর") : v === 130 ? tr("Very slow (old wireless)", "খুব ধীর (পুরনো ওয়্যারলেস)") : `${v} ms` }))} />
            <TextInput label={tr("Letters it adds before", "আগে যে অক্ষর যোগ করে")} maxLength={8} value={s.prefix} onChange={e => set({ prefix: e.target.value })} hint={tr("Usually empty", "সাধারণত ফাঁকা")} />
            <TextInput label={tr("Letters it adds after", "পরে যে অক্ষর যোগ করে")} maxLength={8} value={s.suffix} onChange={e => set({ suffix: e.target.value })} hint={tr("Usually empty", "সাধারণত ফাঁকা")} />
          </div>
          <Button className="mt-3" size="sm" variant="ghost" onClick={() => setDevice({ scanner: PLAIN_DEVICE.scanner })}>{tr("Back to normal", "আগের মতো করুন")}</Button>
        </details>
        <CameraTry />
      </div>
    </Card>
  );
}
function CameraTry() {
  const { tr } = useLocale();
  const [code, setCode] = useState("");
  return (
    <div className="flex items-center gap-3">
      <ScanButton onCode={setCode} />
      <span className="min-w-0 flex-1 text-[13px] text-neutral-600">{code ? <>{tr("The camera read", "ক্যামেরা পড়েছে")} <b className="font-mono text-black">{code}</b></> : tr("No scanner? The camera of this device reads barcodes too. Press to try.", "স্ক্যানার নেই? এই ডিভাইসের ক্যামেরাও বারকোড পড়ে। চেপে দেখুন।")}</span>
    </div>
  );
}

function Counter() {
  const { tr } = useLocale();
  const { tenant } = useEntitlement();
  const { activeBranch } = useMerchantNav();
  const list = tenant.registers.filter(r => r.branchId === activeBranch.id);
  const [id, setId] = useState(() => savedRegister(tenant.id, activeBranch.id) ?? list[0]?.id ?? "");
  if (!list.length) return null;
  return (
    <Card title={tr("This counter", "এই কাউন্টার")} subtitle={tr("Sales on this device are counted here.", "এই ডিভাইসের বিক্রি এখানে গোনা হয়।")}>
      <Select label={tr("Counter", "কাউন্টার")} value={list.some(r => r.id === id) ? id : list[0].id} onChange={v => { setId(v); saveRegister(tenant.id, activeBranch.id, v); }} options={list.map(r => ({ value: r.id, label: r.name }))} />
    </Card>
  );
}

export default function Devices() {
  const { tr } = useLocale();
  const { go, activeBranch } = useMerchantNav();
  const can = useCan();
  const tips: [string, string][] = [
    [tr("Handheld Android POS", "হাতে ধরা অ্যান্ড্রয়েড POS"), tr("Open the shop in Chrome and choose “Add to Home screen”. The scan button works when its output is set to keyboard with Enter. The built-in printer works through the RawBT app.", "Chrome এ দোকান খুলে “Add to Home screen” দিন। স্ক্যান বোতামের আউটপুট keyboard ও Enter দিলে চলবে। নিজস্ব প্রিন্টার RawBT অ্যাপ দিয়ে চলে।")],
    [tr("Counter computer", "কাউন্টারের কম্পিউটার"), tr("Use Chrome or Edge. Plug in the scanner, scan once in the test box above, and it is ready.", "Chrome বা Edge নিন। স্ক্যানার লাগিয়ে উপরের ঘরে একবার স্ক্যান করলেই প্রস্তুত।")],
    [tr("Phone or tablet", "ফোন বা ট্যাবলেট"), tr("The camera works as the scanner. Small Bluetooth printers connect from Chrome on Android; on iPhone and iPad use the print window.", "ক্যামেরাই স্ক্যানার। ছোট ব্লুটুথ প্রিন্টার অ্যান্ড্রয়েডের Chrome থেকে যুক্ত হয়; iPhone ও iPad এ প্রিন্ট উইন্ডো নিন।")],
  ];
  return (
    <Page title={tr("POS devices", "POS ডিভাইস")} subtitle={tr("The printer, cash drawer and scanner of this device. Every computer, tablet or handheld is set up once, on itself.", "এই ডিভাইসের প্রিন্টার, ক্যাশ ড্রয়ার ও স্ক্যানার। প্রতিটি কম্পিউটার, ট্যাবলেট বা মেশিন একবার নিজের মধ্যে সেট করতে হয়।")}
      actions={can("settings.manage") && <Button variant="secondary" icon="settings" onClick={() => go("settings/printers")}>{tr("Shop's printer settings", "দোকানের প্রিন্টার সেটিংস")}</Button>}>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4"><Counter key={activeBranch.id} /><ReceiptPrinter /></div>
        <div className="min-w-0 space-y-4"><Scanner /><LabelPrinter />
          <Card title={tr("Good to know", "জেনে রাখুন")}>
            <ul className="space-y-3">{tips.map(([a, b]) => <li key={a} className="flex gap-3 text-[13px] leading-relaxed text-neutral-600"><Icon name="info" size={16} className="mt-0.5 shrink-0 text-black" /><span><b className="block text-black">{a}</b>{b}</span></li>)}</ul>
          </Card>
        </div>
      </div>
    </Page>
  );
}
