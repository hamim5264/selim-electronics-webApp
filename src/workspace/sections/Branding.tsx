// Settings → Branding (API mode): what the platform is called, its logos and its tab icon. They show at once on the
// website, the sign-in pages, every shop's admin, receipts and messages.
import { saveBrandPicture } from "../../api/pictures";
import { brand, setBrand, useBrand } from "../../brand";
import type { BrandPicture } from "@devengine/contracts/pictures";
import { useToast } from "../../ui/Toast";
import { StickySaveBar, TextInput } from "../../ui/Form";
import PicturePicker from "../../ui/PicturePicker";
import { BrandIcon, DevEngineLogo } from "../../marketing/brand";
import { Card } from "../kit";
import { W, errorText } from "../wsData";
import { useDraft } from "./settingsDraft";

export default function Branding() {
  const b = useBrand(), d = useDraft("general"), toast = useToast();
  const set = (kind: BrandPicture, done: string) => async (file: File | null) => { setBrand(await saveBrandPicture(kind, file)); toast(file ? `${done} saved` : `${done} removed`); };
  const name = d.draft.name.trim();
  const picture = (kind: BrandPicture, label: string, hint: string, preview: React.ReactNode) => {
    const save = set(kind, label);
    return <PicturePicker label={label} hint={hint} preview={preview} has={!!b[kind]} describe={errorText} onPick={save} onRemove={() => save(null)} />;
  };
  const box = "flex h-20 w-36 items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 p-3";
  return (
    <div className="grid max-w-5xl items-start gap-4 lg:grid-cols-2">
      <Card title="Name and logos">
        <div className="space-y-6">
          <TextInput label="Platform name" value={d.draft.name} maxLength={60} error={name.length < 2 ? "Enter a name" : undefined} onChange={e => d.setDraft({ ...d.draft, name: e.target.value })} hint="On the website, in every shop's admin, in SMS and emails, and on receipts (“Powered by …”)." />
          {picture("logo", "Logo", "For light backgrounds. A wide PNG with a clear background looks best.", <span className={`${box} bg-white`}>{b.logo ? <img src={b.logo} alt="" className="max-h-full max-w-full object-contain" /> : <DevEngineLogo tone="dark" className="w-[110px]" />}</span>)}
          {picture("logoDark", "Logo for dark backgrounds", "For the black sign-in pages and the footer. Without one, the logo above is shown on a white plate.", <span className={`${box} bg-black`}>{b.logoDark ? <img src={b.logoDark} alt="" className="max-h-full max-w-full object-contain" /> : <DevEngineLogo tone="light" className="w-[110px]" />}</span>)}
          {picture("icon", "Tab icon (favicon)", "Square. The small picture in the browser tab and in the menu.", <span className={`${box} bg-black`}><BrandIcon className="h-12 w-12" /></span>)}
        </div>
      </Card>
      <Card title="How it looks" subtitle="With what is saved now">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-neutral-200">
            <div className="flex items-center gap-2 bg-neutral-200 px-3 pt-2"><span className="flex max-w-[210px] items-center gap-2 rounded-t-lg bg-white px-3 py-1.5 text-[12px]"><span className="flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded bg-black"><BrandIcon className="h-4 w-4" /></span><span className="truncate">{brand.name}</span></span></div>
            <div className="flex h-20 items-center bg-white px-5"><DevEngineLogo tone="dark" className="w-[150px]" /></div>
            <div className="flex h-20 items-center bg-black px-5"><DevEngineLogo tone="light" className="w-[150px]" /></div>
          </div>
          <p className="text-[12.5px] text-neutral-500">Pictures show as soon as they are uploaded. Pages that are open already change within five minutes, or when they are reloaded. Shops keep their own logo and tab icon in their settings.</p>
        </div>
      </Card>
      <StickySaveBar dirty={d.dirty && name.length >= 2} onDiscard={d.reset} onSave={() => { W.saveSettings("general", { ...d.draft, name }).then(() => { setBrand({ ...b, name }); toast("Name saved"); }, e => toast(errorText(e), "error")); }} />
    </div>
  );
}
