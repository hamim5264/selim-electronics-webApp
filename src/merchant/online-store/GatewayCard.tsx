// The shop's SSLCommerz account (connected mode). The password goes to the server once and never comes back.
import { useState } from "react";
import { useSaving } from "../../data/shop/shopActions";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import { useToast } from "../../ui/Toast";
import { Card, PlanNote } from "../kit";
import { useOnlineStore } from "./store";

export default function GatewayCard({ allowed, writable }: { /** the plan has online payment */ allowed: boolean; writable: boolean }) {
  const { tr, date } = useLocale();
  const { gateway: g, saveGateway, removeGateway } = useOnlineStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, saving] = useSaving();
  const [storeId, setStoreId] = useState(g?.storeId ?? "");
  const [password, setPassword] = useState("");
  const [sandbox, setSandbox] = useState(g?.sandbox ?? true);
  const changed = storeId.trim() !== (g?.storeId ?? "") || sandbox !== (g?.sandbox ?? true) || !!password;
  const save = () => void saving(async () => { await saveGateway({ storeId: storeId.trim(), password, sandbox }); setPassword(""); toast(tr("SSLCommerz connected", "SSLCommerz যুক্ত হয়েছে")); });
  const remove = () => void saving(async () => {
    if (!(await confirm({ title: tr("Disconnect SSLCommerz?", "SSLCommerz বিচ্ছিন্ন করবেন?"), body: tr("Customers can't pay online any more. The stored password is deleted.", "গ্রাহকরা আর অনলাইনে পেমেন্ট করতে পারবেন না। রাখা পাসওয়ার্ড মুছে যাবে।"), confirmLabel: tr("Disconnect", "বিচ্ছিন্ন"), tone: "danger" }))) return;
    await removeGateway(); setStoreId(""); setPassword(""); setSandbox(true);
  });
  return (
    <Card title={tr("Online payment (SSLCommerz)", "অনলাইন পেমেন্ট (SSLCommerz)")} subtitle={tr("bKash, Nagad, Rocket and cards. The money goes straight to your own SSLCommerz account.", "বিকাশ, নগদ, রকেট ও কার্ড। টাকা সরাসরি আপনার SSLCommerz অ্যাকাউন্টে যায়।")}
      actions={g ? <StatusBadge tone={g.sandbox ? "warning" : "success"}>{g.sandbox ? tr("Test mode", "টেস্ট মোড") : tr("Connected", "যুক্ত")}</StatusBadge> : <StatusBadge>{tr("Not connected", "যুক্ত নয়")}</StatusBadge>}>
      {!allowed ? <PlanNote>{tr("Online payment needs a higher plan.", "অনলাইন পেমেন্টের জন্য বড় প্ল্যান লাগবে।")}</PlanNote> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextInput label={tr("Store ID", "স্টোর আইডি")} autoComplete="off" value={storeId} onChange={e => setStoreId(e.target.value)} placeholder="yourshop0live" />
          <Select label={tr("Account", "অ্যাকাউন্ট")} value={sandbox ? "test" : "live"} onChange={v => setSandbox(v === "test")} options={[{ value: "test", label: tr("Test (sandbox): no real money", "টেস্ট (স্যান্ডবক্স): আসল টাকা নয়") }, { value: "live", label: tr("Live", "লাইভ") }]} />
          <div className="sm:col-span-2"><TextInput label={tr("Store password", "স্টোর পাসওয়ার্ড")} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder={g ? "••••••••" : ""} hint={g ? tr("Stored encrypted. Leave empty to keep it.", "এনক্রিপ্ট করে রাখা আছে। একই রাখতে খালি রাখুন।") : tr("From the email SSLCommerz sent you. We check it and store it encrypted.", "SSLCommerz-এর পাঠানো ইমেইলে আছে। যাচাই করে এনক্রিপ্ট করে রাখা হয়।")} /></div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button loading={busy} disabled={!writable || !storeId.trim() || (!password && !g) || !changed} onClick={save}>{g ? tr("Save keys", "কী সেভ করুন") : tr("Connect", "যুক্ত করুন")}</Button>
            {g && <Button variant="ghost" disabled={!writable || busy} onClick={remove}>{tr("Disconnect", "বিচ্ছিন্ন")}</Button>}
            {g && <span className="text-[12px] text-neutral-500">{tr("Connected", "যুক্ত")} {date(g.connectedAt)}</span>}
          </div>
        </div>
      )}
    </Card>
  );
}
