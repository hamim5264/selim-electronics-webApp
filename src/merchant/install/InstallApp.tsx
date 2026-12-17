// "Put it on this device": the button where the browser can install by itself, and the few steps where it can't.
import { useState } from "react";
import { askInstall, thisDevice, useInstall, type Device } from "../../api/installApp";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";

const STEPS: Record<Device, { en: string[]; bn: string[] }> = {
  android: {
    en: ["Open this page in Chrome.", "Tap ⋮ at the top right.", "Tap \"Add to Home screen\", then \"Install\"."],
    bn: ["এই পেজ Chrome-এ খুলুন।", "উপরে ডানে ⋮ চাপুন।", "\"Add to Home screen\" ও তারপর \"Install\" চাপুন।"],
  },
  iphone: {
    en: ["Open this page in Safari.", "Tap the Share button (in newer iPhones it is under ⋯).", "Scroll down, tap \"Add to Home Screen\", then \"Add\".", "Open it from the home screen and sign in once more."],
    bn: ["এই পেজ Safari-তে খুলুন।", "Share বাটন চাপুন (নতুন iPhone-এ ⋯ এর ভেতরে)।", "নিচে গিয়ে \"Add to Home Screen\" ও তারপর \"Add\" চাপুন।", "হোম স্ক্রিন থেকে খুলে আরেকবার সাইন ইন করুন।"],
  },
  computer: {
    en: ["Chrome or Edge: click the install icon at the right end of the address bar.", "Don't see it? Open the browser's menu (⋮ or ⋯) and look for \"Install\".", "Safari on a Mac: File, then \"Add to Dock\"."],
    bn: ["Chrome বা Edge: ঠিকানার ঘরের ডান পাশে ইনস্টল আইকন চাপুন।", "না দেখলে ব্রাউজারের মেনু (⋮ বা ⋯) খুলে \"Install\" খুঁজুন।", "Mac-এর Safari: File, তারপর \"Add to Dock\"।"],
  },
};

export function InstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tr, bn } = useLocale();
  const { ready, installed } = useInstall(), toast = useToast();
  const [device, setDevice] = useState<Device>(thisDevice);
  const shop = useShop(d => (bn ? d.settings.nameBn || d.settings.nameEn : d.settings.nameEn));
  const go = async () => { if (await askInstall()) { toast(tr("Installed", "ইনস্টল হয়েছে")); onClose(); } };
  const steps = STEPS[device][bn ? "bn" : "en"];
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={tr("Install as an app", "অ্যাপ হিসেবে ইনস্টল")} footer={<Button variant="secondary" onClick={onClose}>{tr("Close", "বন্ধ")}</Button>}>
      <div className="space-y-4">
        <p className="text-[13.5px] text-neutral-700">{tr(`${shop || "Your shop"} gets its own icon, opens in its own window, and still opens when the internet is gone.`, `${shop || "আপনার দোকান"} নিজের আইকন পাবে, আলাদা জানালায় খুলবে, ইন্টারনেট না থাকলেও খুলবে।`)}</p>
        {installed ? <p className="flex items-center gap-2 text-[13.5px] font-semibold text-black"><Icon name="checkCircle" size={16} className="text-brand-deep" />{tr("It is installed on this device.", "এই ডিভাইসে ইনস্টল করা আছে।")}</p>
          : ready && <Button block icon="arrowDown" onClick={() => void go()}>{tr("Install on this device", "এই ডিভাইসে ইনস্টল করুন")}</Button>}
        <SegmentedControl value={device} onChange={setDevice} options={[{ value: "android", label: "Android" }, { value: "iphone", label: "iPhone" }, { value: "computer", label: tr("Computer", "কম্পিউটার") }]} />
        <ol className="space-y-2.5">
          {steps.map((s, i) => <li key={s} className="flex gap-3 text-[13.5px] text-neutral-800"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-black text-[12px] font-bold text-white">{bn ? "১২৩৪"[i] : i + 1}</span><span className="pt-0.5">{s}</span></li>)}
        </ol>
      </div>
    </Dialog>
  );
}

const SEEN = "devengine_install_seen";
const seenBefore = () => { try { return localStorage.getItem(SEEN) === "1"; } catch { return true; } };
/** On the home page until it is closed once, and never in the installed app. */
export function InstallHint() {
  const { tr } = useLocale();
  const { installed } = useInstall();
  const [gone, setGone] = useState(seenBefore), [open, setOpen] = useState(false);
  const close = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* private window */ } setGone(true); };
  if (installed || (gone && !open)) return null;
  return (
    <>
      {!gone && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black text-brand"><Icon name="phone" size={17} /></span>
          <p className="min-w-0 flex-1 basis-48 text-[13.5px]"><b className="block text-black">{tr("Put your shop on this device", "দোকানটি এই ডিভাইসে রাখুন")}</b><span className="text-neutral-600">{tr("One tap to open it, like any other app.", "অন্য অ্যাপের মতো এক চাপে খুলবে।")}</span></p>
          <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={close}>{tr("Not now", "এখন না")}</Button><Button size="sm" onClick={() => setOpen(true)}>{tr("Show me how", "কীভাবে")}</Button></div>
        </section>
      )}
      <InstallDialog open={open} onClose={() => { setOpen(false); close(); }} />
    </>
  );
}
