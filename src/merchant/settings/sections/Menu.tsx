// Choose your parts: what this shop doesn't use leaves the menu, the search and the home page. Nothing is deleted, and
// nobody's rights change.
import { DEFAULT_MENU, MENU_PARTS, type MenuChoice } from "@devengine/core/menu";
import { saveSettingsTx } from "../../../data/shop/config";
import { useLocale } from "../../../i18n";
import { StickySaveBar, Toggle } from "../../../ui/Form";
import { Card } from "../../kit";
import { useSectionForm } from "..";

export default function MenuSection() {
  const { tr } = useLocale();
  const f = useSectionForm<MenuChoice>("menu", s => s.menu ?? DEFAULT_MENU);
  const { value: v, setValue: set } = f;
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Simple mode", "সহজ মোড")}>
        <Toggle checked={v.simple} disabled={!f.writable} onChange={simple => set({ ...v, simple })} label={tr("Show only the basics", "শুধু দরকারিগুলো দেখান")}
          description={tr("Home, New sale, Products, Khata, Customers, Expenses and Reports. Settings stay.", "হোম, নতুন বিক্রি, পণ্য, খাতা, গ্রাহক, খরচ ও রিপোর্ট। সেটিংস থাকবে।")} />
      </Card>
      <Card title={tr("Parts of the menu", "মেনুর অংশ")} subtitle={v.simple ? tr("Simple mode is on, so these wait until you turn it off.", "সহজ মোড চালু, তাই বন্ধ করলে এগুলো কাজ করবে।") : tr("Turn off what you don't use. You can turn it on again at any time, with everything in it.", "যা লাগে না বন্ধ করুন। যখন খুশি সব তথ্যসহ আবার চালু করা যাবে।")}>
        <div className="divide-y divide-neutral-100">
          {MENU_PARTS.map(p => (
            <div key={p.key} className="py-1.5">
              <Toggle checked={!v.hidden.includes(p.key)} disabled={!f.writable || v.simple} label={tr(p.en, p.bn)} description={tr(p.hintEn, p.hintBn)}
                onChange={on => set({ ...v, hidden: on ? v.hidden.filter(k => k !== p.key) : [...v.hidden, p.key] })} />
            </div>
          ))}
        </div>
      </Card>
      <p className="text-[12.5px] text-neutral-500">{tr("This changes the menu for everybody in the shop. It doesn't change what each person may do, and links to a page still open it.", "দোকানের সবার মেনু বদলাবে। কে কী করতে পারেন তা বদলাবে না, আর পেজের লিংক আগের মতোই খুলবে।")}</p>
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={() => f.save((d, x, base, c) => saveSettingsTx(d, "menu", { menu: x }, base, c), undefined, x => ({ menu: x }))} onDiscard={f.discard} />
    </fieldset>
  );
}
