// The phone's or tablet's camera as a barcode scanner.
import { useEffect, useRef, useState } from "react";
import { Once, frameReader } from "../../hardware/camera";
import { beep } from "../../hardware/scanner";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { Dialog } from "../../ui/Sheet";

/** `once`: closes after the first code. Otherwise it stays open for the next product. */
export default function CameraScan({ onClose, onCode, once }: { onClose: () => void; onCode: (code: string) => void; once?: boolean }) {
  const { tr, num } = useLocale();
  const video = useRef<HTMLVideoElement>(null), track = useRef<MediaStreamTrack | null>(null);
  const [problem, setProblem] = useState(""), [ready, setReady] = useState(false), [last, setLast] = useState(""), [n, setN] = useState(0), [light, setLight] = useState<boolean | null>(null);
  const cb = useRef({ onCode, onClose, tr });
  cb.current = { onCode, onClose, tr };
  useEffect(() => {
    let gone = false, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>;
    const text = cb.current.tr;
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem(text("The camera needs a secure (https) page and a newer browser.", "ক্যামেরার জন্য নিরাপদ (https) পেজ ও নতুন ব্রাউজার লাগবে।"));
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
      } catch (e) {
        if (gone) return;
        const name = e instanceof DOMException ? e.name : "";
        return setProblem(name === "NotAllowedError" ? text("The camera is blocked. Allow it in the browser's address bar, then open this again.", "ক্যামেরা বন্ধ আছে। ব্রাউজারের ঠিকানা বারে অনুমতি দিয়ে আবার খুলুন।") : name === "NotFoundError" ? text("This device has no camera.", "এই ডিভাইসে ক্যামেরা নেই।") : text("The camera didn't start. Another app may be using it.", "ক্যামেরা চালু হয়নি। অন্য অ্যাপ ব্যবহার করছে হয়তো।"));
      }
      const v = video.current;
      if (gone || !v) { stream.getTracks().forEach(t => t.stop()); return; }
      track.current = stream.getVideoTracks()[0];
      if ((track.current.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setLight(false);
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const read = await frameReader().catch(() => null), seen = new Once();
      if (gone) return;
      if (!read) return setProblem(text("The code reader didn't load. Check the internet and try again.", "কোড রিডার লোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।"));
      setReady(true);
      const look = async () => {
        const code = await read(v).catch(() => null);
        if (gone) return;
        if (code && seen.fresh(code, performance.now())) {
          beep();
          navigator.vibrate?.(40);
          setLast(code);
          setN(x => x + 1);
          if (once) { cb.current.onClose(); cb.current.onCode(code); return; }
          cb.current.onCode(code);
        }
        timer = setTimeout(() => void look(), 110);
      };
      void look();
    })();
    return () => { gone = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, [once]);
  const torch = async () => {
    await track.current?.applyConstraints({ advanced: [{ torch: !light } as MediaTrackConstraintSet] }).then(() => setLight(!light), () => setLight(null));
  };
  return (
    <Dialog open onClose={onClose} title={tr("Scan with the camera", "ক্যামেরায় স্ক্যান")} size="sm"
      footer={<>{light !== null && <Button variant="secondary" icon="zap" onClick={() => void torch()}>{light ? tr("Light off", "আলো বন্ধ") : tr("Light on", "আলো জ্বালান")}</Button>}<Button onClick={onClose}>{once ? tr("Cancel", "বাতিল") : tr("Done", "শেষ")}</Button></>}>
      {problem ? <p role="alert" className="rounded-2xl bg-neutral-100 px-4 py-6 text-center text-[13.5px] text-neutral-700">{problem}</p> : (
        <>
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-black">
            <video ref={video} playsInline muted className="h-full w-full object-cover" />
            <span aria-hidden="true" className="absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-2xl border-2 border-brand" />
            {!ready && <span className="absolute inset-0 grid place-items-center text-[13px] text-white/80">{tr("Starting the camera…", "ক্যামেরা চালু হচ্ছে…")}</span>}
          </div>
          <p role="status" className="mt-3 text-center text-[13px] text-neutral-600">{last ? <><span className="font-mono font-semibold text-black">{last}</span>{!once && ` · ${tr("{n} scanned", "{n}টি স্ক্যান", { n: num(n) })}`}</> : tr("Hold the barcode inside the frame.", "বারকোডটি ফ্রেমের মধ্যে ধরুন।")}</p>
        </>
      )}
    </Dialog>
  );
}
