// Scan anything once: this measures how fast the scanner types and which key it ends with, and sets this device to it.
import { useEffect, useRef, useState } from "react";
import { setDevice, useDevice } from "../../hardware/device";
import { gapFor, readTest, type Key } from "../../hardware/scanner";
import { useLocale } from "../../i18n";

type Result = { ok: boolean; title: string; text: string };
export default function ScannerTest() {
  const { tr, num } = useLocale();
  const s = useDevice().scanner;
  const input = useRef<HTMLInputElement>(null), keys = useRef<Key[]>([]), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [r, setR] = useState<Result | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const finish = () => {
    const typed = input.current?.value ?? "", t = readTest(keys.current);
    keys.current = [];
    if (input.current) input.current.value = "";
    if (!t) {
      // an on-screen keyboard (or a handheld in "input" mode) puts the text in without telling which keys
      if (typed.length >= 4) setR({ ok: false, title: typed, text: tr("The code arrived, but not as key presses. On the machine, set the scan output to keyboard (HID). Until then, tap the search box before you scan.", "কোড এসেছে, কিন্তু কি-বোর্ডের মতো নয়। মেশিনে স্ক্যান আউটপুট keyboard (HID) করুন। ততদিন স্ক্যানের আগে খোঁজার ঘরে চাপ দিন।") });
      return;
    }
    const gap = gapFor(t);
    if (gap === null) return setR({ ok: false, title: t.code, text: tr("That looks typed by hand. Use the scanner.", "এটি হাতে টাইপ করা মনে হচ্ছে। স্ক্যানার দিয়ে করুন।") });
    setDevice({ scanner: { ...s, endKey: t.endKey, gapMs: gap } });
    setR({ ok: true, title: t.code, text: t.endKey === "none" ? tr("It works. {n} letters, no key at the end. This device is set to it.", "কাজ করছে। {n}টি অক্ষর, শেষে কোনো বোতাম নেই। ডিভাইস সেই মতো সেট হয়েছে।", { n: num(t.code.length) }) : tr("It works. {n} letters, then {key}. This device is set to it.", "কাজ করছে। {n}টি অক্ষর, তারপর {key}। ডিভাইস সেই মতো সেট হয়েছে।", { n: num(t.code.length), key: t.endKey }) });
  };
  const later = () => { clearTimeout(timer.current); timer.current = setTimeout(finish, 350); };
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Test: click here, then scan any barcode", "পরীক্ষা: এখানে চেপে যেকোনো বারকোড স্ক্যান করুন")}</span>
        <input ref={input} autoComplete="off" placeholder={tr("Waiting for a scan…", "স্ক্যানের অপেক্ষায়…")} onChange={later}
          onKeyDown={e => {
            if (e.key === "Enter" || (e.key === "Tab" && keys.current.length)) e.preventDefault();
            keys.current.push({ key: e.key, at: performance.now(), repeat: e.repeat });
            later();
          }}
          className="h-14 w-full rounded-2xl border-2 border-dashed border-neutral-300 px-4 text-center font-mono text-[16px] outline-none focus:border-solid focus:border-black" />
      </label>
      {r && <p role="status" className={`mt-2 rounded-xl px-3 py-2 text-[13px] ${r.ok ? "bg-brand/20 text-black" : "bg-amber-50 text-amber-900"}`}><b className="block break-all font-mono">{r.title}</b>{r.text}</p>}
    </div>
  );
}
