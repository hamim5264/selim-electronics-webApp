// Badges on the store's design cards. Which design a shop may use: Super Admin → Store designs (see ./store.tsx).
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";

/** Small badge on a design card: locked by plan, new or popular. */
export function DesignBadge({ locked, badge, hidden }: { locked: boolean; badge?: string; hidden?: boolean }) {
  const { tr } = useLocale();
  if (hidden) return <span className="rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10.5px] font-semibold text-neutral-600">{tr("Retired", "বন্ধ")}</span>;
  if (locked) return <span className="inline-flex items-center gap-1 rounded-full bg-black px-1.5 py-0.5 text-[10.5px] font-semibold text-white"><Icon name="lock" size={10} />{tr("Upgrade", "আপগ্রেড")}</span>;
  if (badge === "new") return <span className="rounded-full bg-cyan-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-cyan-800">{tr("New", "নতুন")}</span>;
  if (badge === "popular") return <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10.5px] font-semibold">{tr("Popular", "জনপ্রিয়")}</span>;
  return null;
}
