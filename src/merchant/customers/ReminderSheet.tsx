// Due reminders (docs/phase-D §5.1): SMS (uses credits, respects DND and opt-out) or WhatsApp click-to-chat,
// sent now or scheduled every N days until paid. Statement links: create, copy, share, revoke.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { createShareLinkTx, queueMessageTx, reminderText, revokeShareLinkTx, setReminderTx, smsSegments, smsUsedThisMonth } from "../../data/shop/ledger";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { ShopDb } from "../../data/shop/types";
import type { Ctx } from "../../data/shop/base";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { statementUrl, useSmsLimit, waLink } from "../money/shared";

/** The customer's live statement link, or a new one (inside the same transaction). */
function ensureLink(d: ShopDb, customerId: string, ctx: Ctx) {
  const live = d.shareLinks.find(l => l.customerId === customerId && !l.revokedAt && new Date(l.expiresAt) > ctx.now);
  return live ? { db: d, link: live } : createShareLinkTx(d, customerId, ctx);
}

export function ReminderSheet({ customerId, onClose }: { customerId: string | null; onClose: () => void }) {
  const { tr, bn, num } = useLocale();
  const { can } = useEntitlement();
  const t = useShopTenant();
  const run = useShopRun();
  const toast = useToast();
  const smsLimit = useSmsLimit();
  const db = useShop(d => d);
  const c = db.customers.find(x => x.id === customerId);
  const sms = can("khata.reminders_sms"), wa = can("khata.reminders_whatsapp");
  const [channel, setChannel] = useState<"sms" | "whatsapp">(sms ? "sms" : "whatsapp");
  const existing = db.reminders.find(r => r.customerId === customerId && r.active);
  const [every, setEvery] = useState(String(existing?.everyDays ?? 0));
  if (!c) return null;
  const link = db.shareLinks.find(l => l.customerId === c.id && !l.revokedAt && new Date(l.expiresAt) > mockNow());
  const preview = reminderText(db, c, link ? statementUrl(t.slug, link.token) : statementUrl(t.slug, "••••"), bn);
  const used = smsUsedThisMonth(db, mockNow());

  const send = () => {
    try {
      let url = "";
      const { message } = run((d, ctx) => {
        const l = ensureLink(d, c.id, ctx);
        url = statementUrl(t.slug, l.link.token);
        return queueMessageTx(l.db, { channel, to: c.phone, customerId: c.id, kind: "reminder", body: reminderText(l.db, c, url, bn) }, ctx, { smsLimit });
      });
      if (channel === "whatsapp") window.open(waLink(c.phone, message.body), "_blank", "noopener");
      const msg = {
        sent: tr("Reminder sent", "রিমাইন্ডার পাঠানো হয়েছে"),
        held_dnd: tr("Quiet hours: it will go at 9am", "নীরব সময়: সকাল ৯টায় যাবে"),
        blocked_opt_out: tr("This customer opted out of SMS", "এই গ্রাহক এসএমএস বন্ধ রেখেছেন"),
        blocked_limit: tr("This month's SMS credits are used up", "এ মাসের এসএমএস ক্রেডিট শেষ"),
      }[message.status];
      toast(msg, message.status === "sent" ? "success" : message.status === "held_dnd" ? "info" : "error");
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  const schedule = () => {
    try {
      run((d, ctx) => setReminderTx(d, { customerId: c.id, channel, everyDays: Number(every) }, ctx));
      toast(Number(every) ? tr(`Reminder every ${every} days until paid`, `পরিশোধ পর্যন্ত প্রতি ${num(Number(every))} দিনে রিমাইন্ডার`) : tr("Scheduled reminder stopped", "নির্ধারিত রিমাইন্ডার বন্ধ"), "success");
    } catch (e) { toast(errorText(e), "error"); }
  };

  return (
    <Sheet open onClose={onClose} title={tr(`Remind ${c.nameEn}`, `${c.nameBn || c.nameEn}-কে মনে করিয়ে দিন`)}
      footer={sms || wa ? <Button block size="lg" icon={channel === "sms" ? "send" : "phone"} disabled={c.due <= 0} onClick={send}>{channel === "sms" ? tr("Send SMS now", "এখনই এসএমএস পাঠান") : tr("Open WhatsApp", "হোয়াটসঅ্যাপ খুলুন")}</Button> : undefined}>
      {!sms && !wa ? <UpgradeCard feature="khata.reminders_sms" compact /> : (
        <div className="space-y-4">
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {(["sms", "whatsapp"] as const).map(ch => {
              const ok = ch === "sms" ? sms : wa;
              return (
                <button key={ch} role="radio" aria-checked={channel === ch} disabled={!ok} onClick={() => setChannel(ch)}
                  className={`flex h-14 flex-col items-center justify-center rounded-2xl border-2 text-[13.5px] font-bold disabled:opacity-40 ${channel === ch ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700"}`}>
                  {ch === "sms" ? "SMS" : "WhatsApp"}
                  <span className="text-[11px] font-medium opacity-70">{ch === "sms" ? tr("uses credits", "ক্রেডিট লাগে") : tr("free", "বিনামূল্যে")}</span>
                </button>
              );
            })}
          </div>
          {channel === "sms" && !c.optInSms && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{tr("This customer opted out of SMS. Use WhatsApp, or ask them to opt in.", "এই গ্রাহক এসএমএস বন্ধ রেখেছেন। হোয়াটসঅ্যাপ ব্যবহার করুন।")}</p>}
          <div>
            <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Message", "বার্তা")}</span>
            <p className="whitespace-pre-wrap rounded-2xl bg-neutral-50 p-3.5 text-[13.5px] leading-relaxed text-neutral-800">{preview}</p>
            {channel === "sms" && <p className="mt-1.5 text-[12px] text-neutral-500">{tr(`${smsSegments(preview)} SMS part(s) · ${used} sent this month${smsLimit === -1 ? "" : ` of ${smsLimit}`}. Quiet hours ${db.settings.khata.dndStart}:00–${db.settings.khata.dndEnd}:00.`, `${num(smsSegments(preview))} অংশ · এ মাসে ${num(used)}টি পাঠানো${smsLimit === -1 ? "" : ` (সীমা ${num(smsLimit)})`}। নীরব সময় ${num(db.settings.khata.dndStart)}টা–${num(db.settings.khata.dndEnd)}টা।`)}</p>}
          </div>
          <div className="rounded-2xl border border-neutral-200 p-3.5">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Select label={tr("Repeat until paid", "পরিশোধ না হওয়া পর্যন্ত")} value={every} onChange={setEvery}
                  options={[{ value: "0", label: tr("Don't repeat", "পুনরাবৃত্তি নয়") }, ...[3, 7, 15, 30].map(n => ({ value: String(n), label: tr(`Every ${n} days`, `প্রতি ${num(n)} দিন`) }))]} />
              </div>
              <Button variant="secondary" onClick={schedule}>{tr("Save schedule", "সংরক্ষণ")}</Button>
            </div>
            {existing && <p className="mt-2 text-[12px] text-neutral-500">{tr(`Next: ${new Date(existing.nextAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })} by ${existing.channel}`, `পরবর্তী: ${new Date(existing.nextAt).toLocaleString("bn-BD", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })}`)}</p>}
          </div>
        </div>
      )}
    </Sheet>
  );
}

export function StatementShare({ customerId, onClose }: { customerId: string | null; onClose: () => void }) {
  const { tr, num, date } = useLocale();
  const t = useShopTenant();
  const run = useShopRun();
  const toast = useToast();
  const links = useShop(d => d.shareLinks);
  const c = useShop(d => d.customers.find(x => x.id === customerId));
  const days = useShop(d => d.settings.khata.statementDays);
  const [life, setLife] = useState(String(days));
  if (!c) return null;
  const now = mockNow();
  const mine = links.filter(l => l.customerId === c.id);
  const create = () => {
    try {
      const { link } = run((d, ctx) => createShareLinkTx(d, c.id, ctx, Number(life)));
      const url = statementUrl(t.slug, link.token);
      navigator.clipboard?.writeText(url).catch(() => {});
      toast(tr("Link created and copied", "লিংক তৈরি ও কপি হয়েছে"), "success");
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Sheet open onClose={onClose} title={tr("Share statement", "স্টেটমেন্ট শেয়ার")}>
      <div className="space-y-4">
        <p className="text-[13px] text-neutral-600">{tr("A read-only page with the running balance, your shop's name and a pay button. Anyone with the link can see it until it expires.", "চলমান ব্যালান্স, দোকানের নাম ও পে বাটনসহ একটি পাতা। মেয়াদ পর্যন্ত লিংক থাকা যে কেউ দেখতে পারবে।")}</p>
        <div className="flex items-end gap-2">
          <div className="flex-1"><Select label={tr("Expires after", "মেয়াদ")} value={life} onChange={setLife} options={[3, 7, 14, 30].map(n => ({ value: String(n), label: tr(`${n} days`, `${num(n)} দিন`) }))} /></div>
          <Button icon="plus" onClick={create}>{tr("New link", "নতুন লিংক")}</Button>
        </div>
        <ul className="space-y-2">
          {mine.map(l => {
            const url = statementUrl(t.slug, l.token);
            const state = l.revokedAt ? "revoked" : new Date(l.expiresAt) <= now ? "expired" : "live";
            return (
              <li key={l.token} className="rounded-2xl border border-neutral-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate text-[12px] text-neutral-700">{url.replace(/^https?:\/\//, "")}</code>
                  <StatusBadge tone={state === "live" ? "success" : "neutral"}>{state === "live" ? tr("Live", "চালু") : state === "expired" ? tr("Expired", "মেয়াদোত্তীর্ণ") : tr("Revoked", "বাতিল")}</StatusBadge>
                </div>
                <p className="mt-1 text-[12px] text-neutral-500">{tr(`Expires ${date(l.expiresAt)} · ${l.views} views`, `মেয়াদ ${date(l.expiresAt)} · ${num(l.views)} বার দেখা`)}</p>
                {state === "live" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button size="sm" variant="secondary" icon="check" onClick={() => { navigator.clipboard?.writeText(url).catch(() => {}); toast(tr("Copied", "কপি হয়েছে")); }}>{tr("Copy", "কপি")}</Button>
                    <Button size="sm" variant="secondary" icon="external" onClick={() => window.open(url, "_blank", "noopener")}>{tr("Open", "খুলুন")}</Button>
                    <Button size="sm" variant="secondary" icon="phone" onClick={() => window.open(waLink(c.phone, `${c.nameEn}, your statement: ${url}`), "_blank", "noopener")}>WhatsApp</Button>
                    <Button size="sm" variant="ghost" onClick={() => { run((d, ctx) => revokeShareLinkTx(d, l.token, ctx)); toast(tr("Link revoked", "লিংক বাতিল")); }}>{tr("Revoke", "বাতিল")}</Button>
                  </div>
                )}
              </li>
            );
          })}
          {!mine.length && <li className="flex items-center gap-2 text-[13px] text-neutral-500"><Icon name="info" size={14} /> {tr("No links yet", "এখনো কোনো লিংক নেই")}</li>}
        </ul>
      </div>
    </Sheet>
  );
}
