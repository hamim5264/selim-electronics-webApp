// The shop's data is its own (connected mode): the owner makes and downloads a copy of everything, the khata alone, and
// the way in for old data. Also shown when the shop is suspended, so it needs nothing but the sign-in.
import { useEffect, useState } from "react";
import type { DataCopyView } from "@devengine/contracts/open-data";
import { errorText } from "../../../data/shop/actions";
import { dataCopies, downloadCopy, downloadKhata, makeCopy } from "../../../data/shop/ownData";
import { useShopTenant } from "../../../data/shop/store";
import { useRemote } from "../../../data/shop/useRemote";
import { useEntitlement } from "../../../entitlements";
import { useLocale } from "../../../i18n";
import { sizeText } from "../../../i18n/size";
import Button from "../../../ui/Button";
import { SegmentedControl, StatusBadge } from "../../../ui/Display";
import { TextInput } from "../../../ui/Form";
import Icon from "../../../ui/Icon";
import { Dialog } from "../../../ui/Sheet";
import { EmptyState, ErrorState, Skeleton } from "../../../ui/States";
import { useToast } from "../../../ui/Toast";
import { useActor, useCan } from "../../access";
import { Card, useMerchantNav } from "../../kit";

export default function ConnectedData() {
  const { tr, bn } = useLocale();
  const t = useShopTenant(), toast = useToast(), can = useCan(), { go } = useMerchantNav();
  const { member } = useActor();
  const locked = useEntitlement().effective.mode === "locked";
  const [busy, setBusy] = useState<"xlsx" | "pdf" | null>(null);
  const khata = async (format: "xlsx" | "pdf") => {
    setBusy(format);
    try { await downloadKhata(t, format, bn ? "bn" : "en"); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(null); }
  };
  return (
    <div className="space-y-4">
      {member.owner ? (
        <>
          <Copies />
          <Card title={tr("Khata only", "শুধু খাতা")} subtitle={tr("Who owes you and how much, on one list. Excel has every entry too.", "কার কাছে কত পাওনা, এক তালিকায়। Excel-এ প্রতিটি এন্ট্রিও আছে।")}>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon="arrowDown" loading={busy === "pdf"} disabled={!!busy} onClick={() => void khata("pdf")}>{tr("Khata PDF", "খাতা PDF")}</Button>
              <Button variant="secondary" icon="arrowDown" loading={busy === "xlsx"} disabled={!!busy} onClick={() => void khata("xlsx")}>{tr("Khata Excel", "খাতা Excel")}</Button>
            </div>
          </Card>
        </>
      ) : (
        <Card title={tr("Copy of everything", "সবকিছুর কপি")}>
          <p className="flex items-start gap-2 text-[13.5px] text-neutral-700"><Icon name="lock" size={15} className="mt-0.5 shrink-0" />{tr("Only the shop's owner can download a copy of everything.", "শুধু দোকান মালিক সবকিছুর কপি নামাতে পারেন।")}</p>
        </Card>
      )}
      {!locked && can("catalog.bulk_import") && (
        <Card title={tr("Bring your old data", "পুরোনো ডেটা আনুন")} subtitle={tr("Customers with their dues, suppliers, products and stock, from an Excel or CSV file.", "Excel বা CSV ফাইল থেকে বাকিসহ গ্রাহক, সাপ্লায়ার, পণ্য ও স্টক।")}>
          <Button variant="secondary" icon="upload" onClick={() => go("moving")}>{tr("Choose a file", "ফাইল বাছুন")}</Button>
        </Card>
      )}
    </div>
  );
}

function Copies() {
  const { tr, bn, date, num } = useLocale();
  const t = useShopTenant(), toast = useToast();
  const list = useRemote(t.id, () => dataCopies(t));
  const [asking, setAsking] = useState(false), [getting, setGetting] = useState<string | null>(null);
  const waiting = !!list.data?.some(c => c.status === "queued");
  const { reload } = list;
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void reload(), 4000);
    return () => clearInterval(id);
  }, [waiting, reload]);
  const get = async (c: DataCopyView) => {
    setGetting(c.id);
    try { await downloadCopy(t, c); } catch (e) { toast(errorText(e), "error"); } finally { setGetting(null); }
  };
  return (
    <Card title={tr("Copy of everything", "সবকিছুর কপি")} subtitle={tr("Your shop's data belongs to you. Take it whenever you like, on every plan.", "দোকানের ডেটা আপনার। যেকোনো প্ল্যানে, যখন খুশি নিন।")}
      actions={<Button icon="package" disabled={waiting} onClick={() => setAsking(true)}>{waiting ? tr("Being made…", "তৈরি হচ্ছে…") : tr("Make a copy", "কপি তৈরি করুন")}</Button>}>
      <p className="mb-4 text-[13px] leading-relaxed text-neutral-600">{tr("One ZIP file with Excel files you can read (products, stock, customers with dues, khata, sales, purchases, suppliers, expenses, orders) and the raw tables. It takes a few minutes; we send a notification when it's ready.", "একটি ZIP ফাইলে পড়ার মতো Excel ফাইল (পণ্য, স্টক, বাকিসহ গ্রাহক, খাতা, বিক্রি, ক্রয়, সাপ্লায়ার, খরচ, অর্ডার) ও মূল টেবিলগুলো। কয়েক মিনিট লাগে; তৈরি হলে নোটিফিকেশন পাবেন।")}</p>
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={() => void reload()} />
        : !list.data ? <Skeleton className="h-16 w-full" />
        : !list.data.length ? <EmptyState icon="package" title={tr("No copy yet", "এখনো কোনো কপি নেই")} />
        : (
          <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
            {list.data.map(c => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-3">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-[13.5px] font-semibold text-black">{date(c.createdAt, true)}</span>
                  <span className="block text-[12px] text-neutral-500">
                    {c.by}{c.size !== null && ` · ${sizeText(c.size, num)}`}{c.ready && ` · ${tr("until", "থাকবে")} ${date(c.expiresAt)}`}
                  </span>
                </span>
                {c.ready ? <Button size="sm" variant="secondary" icon="arrowDown" loading={getting === c.id} disabled={!!getting} onClick={() => void get(c)}>{tr("Download", "ডাউনলোড")}</Button>
                  : c.status === "queued" ? <StatusBadge tone="brand">{tr("Being made", "তৈরি হচ্ছে")}</StatusBadge>
                  : c.status === "failed" ? <StatusBadge tone="danger">{tr("Didn't work, try again", "হয়নি, আবার চেষ্টা করুন")}</StatusBadge>
                  : <StatusBadge>{tr("Removed", "মুছে গেছে")}</StatusBadge>}
              </li>
            ))}
          </ul>
        )}
      {asking && <ConfirmOwner onClose={() => setAsking(false)} onDone={c => { setAsking(false); list.set(now => [c, ...now.filter(x => x.id !== c.id)]); toast(bn ? "কপি তৈরি হচ্ছে" : "The copy is being made"); }} />}
    </Card>
  );
}

/** The owner's password or till PIN: whoever finds an open screen can't walk away with the customer list. */
function ConfirmOwner({ onClose, onDone }: { onClose: () => void; onDone: (c: DataCopyView) => void }) {
  const { tr } = useLocale();
  const t = useShopTenant();
  const [by, setBy] = useState<"password" | "pin">("password"), [value, setValue] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const ready = by === "password" ? value.length > 0 : /^\d{4,6}$/.test(value);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true); setError("");
    try { onDone(await makeCopy(t, { [by]: value })); } catch (x) { setError(errorText(x)); setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={tr("Is it you?", "আপনিই তো?")}
      footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button type="submit" form="copy-owner" loading={busy} disabled={!ready}>{tr("Make the copy", "কপি তৈরি করুন")}</Button></>}>
      <form id="copy-owner" onSubmit={e => void send(e)} className="space-y-4">
        <p className="text-[13.5px] text-neutral-700">{tr("The copy holds everything about your shop and your customers.", "কপিতে আপনার দোকান ও গ্রাহকদের সব তথ্য থাকে।")}</p>
        <SegmentedControl value={by} onChange={v => { setBy(v); setValue(""); setError(""); }} options={[{ value: "password", label: tr("Password", "পাসওয়ার্ড") }, { value: "pin", label: tr("Till PIN", "কাউন্টারের পিন") }]} />
        <TextInput key={by} autoFocus type="password" autoComplete={by === "password" ? "current-password" : "off"} inputMode={by === "pin" ? "numeric" : undefined} maxLength={by === "pin" ? 6 : 200}
          label={by === "password" ? tr("Your password", "আপনার পাসওয়ার্ড") : tr("Your PIN", "আপনার পিন")} value={value} onChange={e => setValue(e.target.value)} error={error || undefined} />
      </form>
    </Dialog>
  );
}
