// Buying one used phone or item from a person: who they are, what it is, what was paid.
import { useState } from "react";
import type { UsedCheck, UsedView } from "@devengine/contracts/used-goods";
import { cleanSerial } from "@devengine/core/imei";
import { refreshAfter } from "../../data/shop/connected";
import { postOnce } from "../../data/shop/once";
import { useServerRecord, useTyped, withQuery } from "../../data/shop/serverList";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Product } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { MoneyInput, TextInput, Toggle } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import ScanButton from "../devices/ScanButton";
import { BranchSelect } from "../inventory/shared";
import { Card, Page, ProductPicker, Textarea, productName, useMerchantNav, useScanner } from "../kit";
import PayFields, { CASH, payReady, useDrawer } from "../money/PayFields";
import PhotoField from "../money/PhotoField";
import { suggestSku, useProductLimit } from "../products/shared";
import { useCashDrawer } from "../print";
import { GRADE, usePrintPaper, type Grade } from "./shared";

const digits = (s: string) => toAsciiDigits(s).replace(/\D/g, "");

export default function UsedForm() {
  const { tr, bn, money, date } = useLocale(), { go, activeBranch, branchId: shown } = useMerchantNav(), can = useCan();
  const t = useShopTenant(), toast = useToast(), kick = useCashDrawer(), db = useShop(d => d), printPaper = usePrintPaper();
  const [busy, saving] = useSaving();
  const [branchId, setBranch] = useState(shown === "all" ? activeBranch.id : shown), [product, setProduct] = useState<Product | null>(null), [picking, setPicking] = useState(false), [making, setMaking] = useState(false);
  const [serial, setSerial] = useState(""), [grade, setGrade] = useState<Grade>("B"), [condition, setCondition] = useState(""), [price, setPrice] = useState(0), [pay, setPay] = useState(CASH), [note, setNote] = useState("");
  const [seller, setSeller] = useState({ name: "", phone: "", nid: "", address: "" }), [nidPhoto, setNidPhoto] = useState<string>(), [itemPhoto, setItemPhoto] = useState<string>(), [stated, setStated] = useState(false), [print, setPrint] = useState(true);
  const drawer = useDrawer(branchId, pay.method);
  useScanner(code => setSerial(code), !picking && !making);
  const no = cleanSerial(toAsciiDigits(serial)), typed = useTyped(no);
  const { data: check } = useServerRecord<UsedCheck>(typed.length >= 4 ? withQuery("/used-goods/check", { serial: typed }) : null);
  const known = typed === no ? check : null;
  const nid = digits(seller.nid).length, nidOk = [10, 13, 17].includes(nid), needsSerial = product?.tracking === "serial";
  const back = { label: tr("Used goods", "পুরোনো পণ্য কেনা"), to: "used-goods" };
  if (!can("purchases.create", { write: true })) return <Page title={tr("Buy from a person", "মানুষের কাছ থেকে কিনুন")} back={back}><EmptyState icon="lock" title={tr("Your role can't buy goods", "আপনার রোল পণ্য কিনতে পারে না")} /></Page>;
  const missing = !product ? tr("Choose the product", "পণ্য বাছুন") : needsSerial && !no ? tr("Enter the serial or IMEI", "সিরিয়াল বা IMEI দিন") : known?.inStock ? tr("This serial is already in stock", "এই সিরিয়াল স্টকে আছে")
    : seller.name.trim().length < 2 ? tr("Enter the seller's name", "বিক্রেতার নাম দিন") : digits(seller.phone).length < 11 ? tr("Enter the seller's mobile number", "বিক্রেতার মোবাইল দিন") : !nidOk ? tr("Enter the NID number", "NID নম্বর দিন")
      : !price ? tr("Enter the price", "দাম দিন") : !payReady(pay) ? tr("Enter the transaction ID", "ট্রানজেকশন আইডি দিন") : !stated ? tr("Confirm the seller's statement", "বিক্রেতার ঘোষণা নিশ্চিত করুন") : null;
  const save = () => saving(async () => {
    const u = await postOnce<UsedView>(t, "/used-goods", {
      branchId, productId: product!.id, serial: no || undefined, grade, condition: condition.trim() || undefined, price,
      seller: { name: seller.name.trim(), phone: toAsciiDigits(seller.phone).trim(), nid: digits(seller.nid), address: seller.address.trim() || undefined },
      nidPhoto, itemPhoto, method: pay.method, reference: pay.ref.trim() || undefined, sessionId: drawer?.id ?? null, note: note.trim() || undefined, statement: true,
    });
    if (pay.method === "cash") kick();
    void refreshAfter(t, ["stock", "suppliers", "purchases", "sessions"]);
    toast(tr("Bought: {n} is in stock", "কেনা হয়েছে: {n} স্টকে আছে", { n: u.productName }));
    if (print) printPaper(u, db.settings);
    go(`used-goods/${u.id}`);
  });
  const set = (k: keyof typeof seller) => (e: { target: { value: string } }) => setSeller({ ...seller, [k]: e.target.value });
  return (
    <Page title={tr("Buy from a person", "মানুষের কাছ থেকে কিনুন")} back={back}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("Item", "পণ্য")}>
          <div className="space-y-4">
            <BranchSelect label={tr("Goes into stock at", "যে শাখায় স্টক হবে")} value={branchId} onChange={setBranch} />
            <div>
              <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Product", "পণ্য")}</span>
              {product && <p className="mb-2 text-[14px] font-semibold text-black">{productName(db, product, bn)} <span className="font-mono text-[12px] font-normal text-neutral-500">{product.sku}</span></p>}
              <div className="flex flex-wrap gap-2"><Button variant="secondary" icon="search" onClick={() => setPicking(true)}>{product ? tr("Choose another", "অন্যটি বাছুন") : tr("Choose a product", "পণ্য বাছুন")}</Button>{can("products.create", { write: true }) && <Button variant="secondary" icon="plus" onClick={() => setMaking(true)}>{tr("New used product", "নতুন পুরোনো পণ্য")}</Button>}</div>
            </div>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1"><TextInput label={needsSerial ? tr("Serial / IMEI", "সিরিয়াল / IMEI") : tr("Serial / IMEI (optional)", "সিরিয়াল / IMEI (ঐচ্ছিক)")} value={serial} maxLength={80} autoComplete="off" onChange={e => setSerial(e.target.value)} /></div>
              <ScanButton onCode={setSerial} />
            </div>
            {known && (known.inStock || known.imei || known.known.length > 0 || known.boughtBefore.length > 0) && (
              <div role="status" className={`space-y-1.5 rounded-xl border px-3.5 py-3 text-[13px] ${known.inStock ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                {known.inStock && <p className="font-semibold">{tr("{p} with this serial is already in stock. It can't be bought again.", "এই সিরিয়ালের {p} স্টকে আছে। আবার কেনা যাবে না।", { p: known.inStock.productName })}</p>}
                {known.imei === "length" && <p>{tr("An IMEI has 15 digits. Check the number (dial *#06# on the phone).", "IMEI ১৫ সংখ্যার হয়। নম্বরটি মিলিয়ে দেখুন (ফোনে *#06# চাপুন)।")}</p>}
                {known.imei === "check" && <p>{tr("This doesn't look like a real IMEI. Check the number (dial *#06# on the phone).", "এটি আসল IMEI মনে হচ্ছে না। নম্বরটি মিলিয়ে দেখুন (ফোনে *#06# চাপুন)।")}</p>}
                {known.known.map(s => <p key={s.id}>{tr("Your shop knows this serial: {p}. Check who bought it.", "এই সিরিয়াল আপনার দোকানের চেনা: {p}। কে কিনেছিল দেখে নিন।", { p: s.productName })}</p>)}
                {known.boughtBefore.map(b => <p key={b.id}>{tr("Bought before on {d} ({n}).", "আগে {d} তারিখে কেনা ({n})।", { d: date(b.at), n: b.number })}</p>)}
              </div>
            )}
            <fieldset>
              <legend className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{tr("Condition", "অবস্থা")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(GRADE) as Grade[]).map(g => <button key={g} type="button" aria-pressed={grade === g} onClick={() => setGrade(g)} className={`min-h-11 rounded-xl border px-3 py-2 text-left text-[13px] ${grade === g ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}><span className="font-bold">{g}</span> {tr(...GRADE[g])}</button>)}
              </div>
            </fieldset>
            <Textarea label={tr("What is with it, what is wrong (optional)", "সাথে কী আছে, কী সমস্যা (ঐচ্ছিক)")} value={condition} onChange={setCondition} rows={2} />
            <PhotoField label={tr("Photo of the item (optional)", "পণ্যের ছবি (ঐচ্ছিক)")} value={itemPhoto} onChange={setItemPhoto} />
          </div>
        </Card>
        <div className="space-y-4">
          <Card title={tr("Seller", "বিক্রেতা")}>
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInput label={tr("Name", "নাম")} value={seller.name} maxLength={160} onChange={set("name")} />
                <TextInput label={tr("Mobile", "মোবাইল")} inputMode="tel" value={seller.phone} maxLength={30} onChange={set("phone")} />
                <TextInput label={tr("NID number", "NID নম্বর")} inputMode="numeric" value={seller.nid} maxLength={20} onChange={set("nid")} error={nid > 0 && !nidOk ? tr("10, 13 or 17 digits", "১০, ১৩ বা ১৭ সংখ্যা") : undefined} />
                <TextInput label={tr("Address (optional)", "ঠিকানা (ঐচ্ছিক)")} value={seller.address} maxLength={300} onChange={set("address")} />
              </div>
              <PhotoField label={tr("Photo of the NID (optional)", "NID এর ছবি (ঐচ্ছিক)")} value={nidPhoto} onChange={setNidPhoto} hint={tr("Private. Only people who may buy goods can open it, and each opening is written down.", "ব্যক্তিগত। শুধু যারা পণ্য কিনতে পারেন তারা খুলতে পারেন, প্রতিবার খোলা লেখা থাকে।")} />
            </div>
          </Card>
          <Card title={tr("Payment", "পরিশোধ")}>
            <div className="space-y-4">
              <MoneyInput label={tr("Price paid", "যে দামে কেনা")} paisa={price} onChange={setPrice} />
              <PayFields value={pay} onChange={setPay} branchId={branchId} out />
              <Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} />
              <Toggle checked={stated} onChange={setStated} label={tr("The seller says the item is theirs and isn't stolen", "বিক্রেতা বলেছেন পণ্যটি তার নিজের, চুরির নয়")} description={tr("It is printed on the paper for them to sign.", "রসিদে লেখা থাকে, তিনি স্বাক্ষর করবেন।")} />
              <Toggle checked={print} onChange={setPrint} label={tr("Print the paper", "রসিদ প্রিন্ট করুন")} />
              <Button block size="lg" icon="check" loading={busy} disabled={!!missing} onClick={() => void save()}>{price ? tr("Buy for {a}", "{a} দিয়ে কিনুন", { a: money(price) }) : tr("Buy", "কিনুন")}</Button>
              {missing && <p className="text-center text-[12.5px] text-neutral-500">{missing}</p>}
            </div>
          </Card>
        </div>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} onPick={setProduct} filter={p => p.kind !== "service" && p.kind !== "bundle" && p.trackStock && p.tracking !== "batch"} branchId={branchId} title={tr("What are you buying?", "কী কিনছেন?")} />
      {making && <NewUsed onClose={() => setMaking(false)} onMade={p => { setProduct(p); setMaking(false); }} />}
    </Page>
  );
}

/** A product of its own for used pieces, so their cost and price stay apart from new ones. */
function NewUsed({ onClose, onMade }: { onClose: () => void; onMade: (p: Product) => void }) {
  const { tr } = useLocale(), db = useShop(d => d), act = useShopActions(), limit = useProductLimit();
  const [busy, saving] = useSaving();
  const [name, setName] = useState(""), [price, setPrice] = useState(0), [serial, setSerial] = useState(true);
  const unit = db.units.find(u => u.base) ?? db.units[0];
  const save = () => saving(async () => {
    const vat = db.settings.vat;
    onMade(await act.saveProduct({
      input: { kind: "standard", nameEn: name.trim(), sku: suggestSku(db, name.trim()), unitId: unit.id, trackStock: true, tracking: serial ? "serial" : "none", vatRate: vat.status === "vat" ? vat.defaultRate : 0, sdRate: 0, priceIncludesVat: vat.pricesIncludeVat, cost: 0, price, online: { published: false, slug: "" } },
      variants: [], maxProducts: limit.max,
    }));
  });
  return (
    <Dialog open onClose={onClose} size="sm" title={tr("New used product", "নতুন পুরোনো পণ্য")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={name.trim().length < 2 || !price || !unit || limit.full} onClick={() => void save()}>{tr("Add it", "যোগ করুন")}</Button></>}>
      <div className="space-y-3">
        <TextInput data-autofocus label={tr("Name", "নাম")} value={name} maxLength={160} placeholder={tr("e.g. Redmi Note 12 (used)", "যেমন: Redmi Note 12 (পুরোনো)")} onChange={e => setName(e.target.value)} />
        <MoneyInput label={tr("Selling price", "বিক্রির দাম")} paisa={price} onChange={setPrice} />
        <Toggle checked={serial} onChange={setSerial} label={tr("Has a serial or IMEI", "সিরিয়াল বা IMEI আছে")} />
        {limit.full && <p className="text-[12.5px] text-red-600">{tr("Your plan's product limit is reached.", "আপনার প্ল্যানের পণ্যের সীমা শেষ।")}</p>}
        <p className="text-[12.5px] text-neutral-500">{tr("VAT follows your shop's usual rate. Change it on the product's page if used goods need another one.", "ভ্যাট দোকানের সাধারণ হারে বসে। পুরোনো পণ্যে অন্য হার লাগলে পণ্যের পাতায় বদলান।")}</p>
      </div>
    </Dialog>
  );
}
