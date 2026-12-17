// "My profile" of somebody who works at a shop: their photo, which everybody may see, who they are here, and their PIN.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { saveAvatar } from "../../api/pictures";
import { useShopSession } from "../../api/shopSession";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { PageHeader } from "../../ui/Display";
import PicturePicker from "../../ui/PicturePicker";
import { useToast } from "../../ui/Toast";
import { useActor } from "../access";
import { Card, useMerchantNav } from "../kit";
import { MyPinDialog } from "../shell/TillControls";

export default function Profile() {
  const { tr, bn } = useLocale();
  const { me, reload } = useShopSession();
  const { member, role } = useActor();
  const { branches } = useMerchantNav();
  const tenant = useShopTenant();
  const toast = useToast();
  const [pin, setPin] = useState(false);
  if (!me) return null;
  const { user } = me;
  const set = async (file: File | null) => {
    await saveAvatar("shop", "/me/avatar", file);
    await reload();
    toast(file ? tr("Photo saved", "ছবি সেভ হয়েছে") : tr("Photo removed", "ছবি সরানো হয়েছে"));
  };
  const at = member.branchIds.length ? branches.filter(b => member.branchIds.includes(b.id)) : [];
  const rows: [string, string][] = [
    [tr("Phone", "ফোন"), user.phone], [tr("Email", "ইমেইল"), user.email ?? "—"], [tr("Role", "ভূমিকা"), role ? (bn ? role.nameBn || role.name : role.name) : "—"],
    [tr("Branches", "শাখা"), at.length ? at.map(b => (bn ? b.nameBn : b.nameEn)).join(", ") : tr("Every branch", "সব শাখা")],
  ];
  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title={tr("My profile", "আমার প্রোফাইল")} subtitle={user.name} />
        <Card title={tr("Photo", "ছবি")}>
          <PicturePicker
            has={!!user.avatar} preview={<Avatar src={user.avatar} name={user.name} size={88} />} onPick={set} onRemove={() => set(null)}
            hint={tr("Everybody can see it: your team, and whoever opens its address.", "সবাই দেখতে পারে: আপনার টিম, আর যে ছবির ঠিকানা খোলে।")}
            text={{ upload: tr("Upload photo", "ছবি আপলোড"), change: tr("Change photo", "ছবি বদলান"), remove: tr("Remove", "সরান"), unreadable: tr("This file isn't a picture we can read. Use a JPG, PNG or WebP.", "এই ফাইলটি পড়া যায় না। JPG, PNG বা WebP দিন।") }}
            describe={e => (e instanceof ApiError ? e.message : tr("Couldn't save the photo. Try again.", "ছবি সেভ হয়নি। আবার চেষ্টা করুন।"))}
          />
        </Card>
        <Card title={tr("About you", "আপনার তথ্য")}>
          <dl className="divide-y divide-neutral-100">
            {rows.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 py-2.5 text-[13.5px]"><dt className="text-neutral-500">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-black">{v}</dd></div>)}
          </dl>
        </Card>
        <Card title={tr("PIN for the till", "টিলের পিন")} subtitle={tr("To switch quickly on a shared till and to clock in.", "শেয়ার করা টিলে দ্রুত বদলাতে ও হাজিরা দিতে।")}>
          <Button variant="secondary" icon="lock" onClick={() => setPin(true)}>{tr("Set my PIN", "আমার পিন দিন")}</Button>
        </Card>
      </div>
      <MyPinDialog slug={tenant.slug} open={pin} onClose={() => setPin(false)} />
    </div>
  );
}
