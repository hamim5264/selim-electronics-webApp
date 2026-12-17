// The installed app can stay open for days. When a newer version is on the server this says so; nothing reloads by
// itself, because somebody may be in the middle of a sale.
import { useNewVersion } from "../../api/offlineApp";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";

export default function NewVersion() {
  const { tr } = useLocale();
  if (!useNewVersion()) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 bg-neutral-100 px-4 py-2 text-[12.5px] text-neutral-800 sm:px-5">
      <Icon name="sparkle" size={14} /><span className="min-w-0 flex-1 font-medium">{tr("A new version is ready. Finish what you are doing first.", "নতুন সংস্করণ তৈরি। আগে হাতের কাজ শেষ করুন।")}</span>
      <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>{tr("Use it now", "এখনই নিন")}</Button>
    </div>
  );
}
