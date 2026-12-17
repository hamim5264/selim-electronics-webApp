// Courier accounts (docs/phase-E §4): connect with an API key (tested, then stored masked), set the default.
import { useState } from "react";
import { shopConnected } from "../../data/shop/connected";
import { COURIERS, type CourierMeta } from "../../data/shop/couriers";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Card, PlanNote } from "../kit";
import { useOrderRights } from "../orders/shared";
import ServerCouriers from "./ServerCouriers";

export default shopConnected ? ServerCouriers : DemoCouriers; // fixed per build

function DemoCouriers() {
  const { tr, bn, date } = useLocale();
  const { can, planName } = useEntitlement();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { settings: writable } = useOrderRights();
  const accounts = useShop(d => d.courierAccounts);
  const shopName = useShop(d => d.settings.nameEn);
  const [connecting, setConnecting] = useState<CourierMeta | null>(null);
  const api = can("delivery.courier_api");
  return (
    <div className="space-y-4">
      {!api && <PlanNote>{tr(`Connecting couriers by API (book from DevEngine, live tracking, payout matching) is in the ${planName("delivery.courier_api", bn)} plan. On your plan, use “Manual” and type the tracking number.`, `এপিআই দিয়ে কুরিয়ার যুক্ত করা (বুকিং, লাইভ ট্র্যাকিং, পেআউট মেলানো) ${planName("delivery.courier_api", bn)} প্ল্যানে। আপনার প্ল্যানে “ম্যানুয়াল” দিয়ে ট্র্যাকিং নম্বর লিখুন।`)}</PlanNote>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {COURIERS.filter(c => c.key !== "manual").map(c => {
          const a = accounts.find(x => x.courier === c.key);
          return (
            <Card key={c.key}>
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-neutral-900 text-[13px] font-bold text-white">{c.prefix}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><span className="text-[14.5px] font-semibold text-black">{bn ? c.nameBn : c.name}</span>{a?.isDefault && <StatusBadge tone="brand" dot={false}>{tr("Default", "ডিফল্ট")}</StatusBadge>}</span>
                  <span className="mt-0.5 block text-[12.5px] text-neutral-500">{c.note}</span>
                </span>
              </div>
              {a ? (
                <div className="mt-3 space-y-2">
                  <p className="text-[12.5px] text-neutral-600">{tr("Connected", "যুক্ত")} · {a.pickupStore} · <span className="font-mono">{a.maskedKey}</span> · {date(a.connectedAt)}</p>
                  <div className="flex flex-wrap gap-2">
                    {!a.isDefault && <Button size="sm" variant="secondary" disabled={!writable} loading={busy} onClick={() => void saving(() => actions.makeDefault(c.key))}>{tr("Make default", "ডিফল্ট করুন")}</Button>}
                    <Button size="sm" variant="ghost" disabled={!writable} onClick={() => void saving(async () => { await actions.disconnect(c.key); toast(tr(`${c.name} disconnected`, `${c.nameBn} বিচ্ছিন্ন`), "success"); })}>{tr("Disconnect", "বিচ্ছিন্ন")}</Button>
                  </div>
                </div>
              ) : <div className="mt-3"><Button size="sm" icon="plus" disabled={!writable || !api} onClick={() => setConnecting(c)}>{tr("Connect", "যুক্ত করুন")}</Button></div>}
            </Card>
          );
        })}
      </div>
      <p className="text-[12px] text-neutral-500">{tr("Keys are checked against the courier and stored encrypted; only the last four characters are shown. In this demo any key of 8+ characters connects.", "কী কুরিয়ারে যাচাই করে এনক্রিপ্ট করে রাখা হয়; শুধু শেষ চার অক্ষর দেখা যায়। এই ডেমোতে ৮+ অক্ষরের যেকোনো কী কাজ করে।")}</p>
      {connecting && <ConnectDialog courier={connecting} defaultStore={`${shopName}, main shop`} onClose={() => setConnecting(null)} />}
    </div>
  );
}

function ConnectDialog({ courier, defaultStore, onClose }: { courier: CourierMeta; defaultStore: string; onClose: () => void }) {
  const { tr } = useLocale();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const [key, setKey] = useState("");
  const [store, setStore] = useState(defaultStore);
  const connect = () => void saving(async () => { await actions.connect(courier.key, { sandbox: false, fields: { key }, storeName: store }); toast(tr(`${courier.name} connected`, `${courier.nameBn} যুক্ত হয়েছে`), "success"); onClose(); });
  return (
    <Dialog open onClose={onClose} size="sm" title={tr(`Connect ${courier.name}`, `${courier.nameBn} যুক্ত করুন`)}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!key.trim() || !store.trim()} onClick={connect}>{tr("Test and connect", "যাচাই করে যুক্ত করুন")}</Button></div>}>
      <div className="space-y-3">
        <TextInput label={tr("API key", "এপিআই কী")} type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} hint={tr(`From your ${courier.name} merchant panel → API`, `${courier.nameBn} মার্চেন্ট প্যানেল → এপিআই থেকে`)} />
        <TextInput label={tr("Pickup store", "পিকআপ স্টোর")} value={store} onChange={e => setStore(e.target.value)} />
      </div>
    </Dialog>
  );
}
