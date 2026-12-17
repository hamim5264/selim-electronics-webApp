// Opens the camera as a scanner. What it reads goes where a real scanner's codes go on this screen, or to `onCode`.
import { lazy, Suspense, useState } from "react";
import { giveCode } from "../../hardware/scanner";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";

const CameraScan = lazy(() => import("./CameraScan"));
const hasCamera = typeof navigator !== "undefined" && !!navigator.mediaDevices;

export default function ScanButton({ onCode, small, className = "" }: { /** one code, then it closes */ onCode?: (code: string) => void; small?: boolean; className?: string }) {
  const { tr } = useLocale();
  const [open, setOpen] = useState(false);
  if (!hasCamera) return null;
  const label = tr("Scan with the camera", "ক্যামেরায় স্ক্যান");
  return (
    <>
      <button type="button" onClick={e => { e.preventDefault(); setOpen(true); }} aria-label={label} title={label}
        className={className || (small ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-black" : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-black hover:border-black")}>
        <Icon name="camera" size={small ? 17 : 18} />
      </button>
      {open && <Suspense fallback={null}><CameraScan once={!!onCode} onClose={() => setOpen(false)} onCode={onCode ?? (code => void giveCode(code))} /></Suspense>}
    </>
  );
}
