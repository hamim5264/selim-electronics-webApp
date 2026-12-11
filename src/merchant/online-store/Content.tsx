// Store pages (About, size chart, FAQ…) and the header/footer menus (docs/phase-F §4.2).
import { useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { POLICY_KINDS, deletePageTx, saveMenusTx, savePageTx } from "../../data/shop/storefront";
import { useShop } from "../../data/shop/store";
import type { MenuItem, StorePage } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button, { IconButton } from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { Card, Textarea, useWritable } from "../kit";
import { storeUrl } from "./Overview";

export function PagesList() {
  const { tr, date } = useLocale();
  const { tenant } = useEntitlement();
  const writable = useWritable();
  const pages = useShop(d => d.store.pages);
  const [edit, setEdit] = useState<StorePage | null | undefined>(undefined);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button icon="plus" disabled={!writable} onClick={() => setEdit(null)}>{tr("New page", "নতুন পেজ")}</Button></div>
      {pages.length === 0 ? <EmptyState icon="book" title={tr("No pages yet", "এখনো পেজ নেই")} body={tr("Add an About page, a size chart or an FAQ.", "আমাদের সম্পর্কে, সাইজ চার্ট বা প্রশ্নোত্তর যোগ করুন।")} /> : (
        <Card pad={false}>
          <ul className="divide-y divide-neutral-100">
            {pages.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="font-semibold">{p.title}</span>{p.published ? <StatusBadge tone="success">{tr("Visible", "দৃশ্যমান")}</StatusBadge> : <StatusBadge>{tr("Hidden", "লুকানো")}</StatusBadge>}</div>
                  <a className="block truncate text-[12.5px] text-neutral-500 underline" href={`${storeUrl(tenant.slug)}/pages/${p.slug}`} target="_blank" rel="noreferrer">/pages/{p.slug}</a>
                </div>
                <span className="text-[12px] text-neutral-500">{date(p.updatedAt)}</span>
                <Button size="sm" variant="secondary" disabled={!writable} onClick={() => setEdit(p)}>{tr("Edit", "এডিট")}</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="text-[12.5px] text-neutral-500">{tr("Shipping, returns, privacy and terms are written in Settings → Policies.", "ডেলিভারি, ফেরত, গোপনীয়তা ও শর্তাবলি সেটিংস → নীতিমালায় লিখুন।")}</p>
      {edit !== undefined && <PageDialog page={edit} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

function PageDialog({ page, onClose }: { page: StorePage | null; onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const [p, setP] = useState({ id: page?.id, slug: page?.slug ?? "", title: page?.title ?? "", titleBn: page?.titleBn ?? "", body: page?.body ?? "", published: page?.published ?? true });
  const save = () => { try { run((d, c) => savePageTx(d, { ...p, slug: p.slug || p.title }, c)); toast(tr("Page saved", "পেজ সেভ হয়েছে")); onClose(); } catch (e) { toast(errorText(e), "error"); } };
  const remove = async () => { if (!page || !(await confirm({ title: tr(`Delete "${page.title}"?`, `"${page.titleBn || page.title}" মুছবেন?`), body: tr("The page and its menu links are removed. This can't be undone.", "পেজ ও এর মেনু লিংক মুছে যাবে। এটি ফেরানো যাবে না।"), confirmLabel: tr("Delete page", "পেজ মুছুন"), tone: "danger" }))) return; run(d => deletePageTx(d, page.id)); onClose(); };
  return (
    <Dialog open onClose={onClose} title={page ? tr("Edit page", "পেজ এডিট") : tr("New page", "নতুন পেজ")} size="lg"
      footer={<div className="flex items-center gap-2">{page && <Button variant="ghost" icon="trash" onClick={remove}>{tr("Delete", "মুছুন")}</Button>}<span className="ml-auto flex gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={save}>{tr("Save", "সেভ")}</Button></span></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextInput label={tr("Title", "শিরোনাম")} value={p.title} onChange={e => setP({ ...p, title: e.target.value })} />
        <TextInput label={tr("Title (Bangla)", "শিরোনাম (বাংলা)")} value={p.titleBn} onChange={e => setP({ ...p, titleBn: e.target.value })} />
        <div className="sm:col-span-2"><TextInput label={tr("Link name", "লিংকের নাম")} hint={tr("Letters, numbers and dashes. Empty = from the title.", "অক্ষর, সংখ্যা ও ড্যাশ। খালি = শিরোনাম থেকে।")} value={p.slug} onChange={e => setP({ ...p, slug: e.target.value })} placeholder="size-chart" /></div>
        <div className="sm:col-span-2"><Textarea label={tr("Content", "লেখা")} rows={10} value={p.body} onChange={v => setP({ ...p, body: v })} /></div>
        <div className="sm:col-span-2"><Toggle checked={p.published} onChange={v => setP({ ...p, published: v })} label={tr("Visible on the store", "স্টোরে দৃশ্যমান")} /></div>
      </div>
    </Dialog>
  );
}

export function NavigationEditor() {
  const { tr, bn } = useLocale();
  const writable = useWritable();
  const run = useShopRun();
  const toast = useToast();
  const db = useShop(d => d);
  const [menus, setMenus] = useState(db.store.menus);
  const dirty = JSON.stringify(menus) !== JSON.stringify(db.store.menus);
  const targets = [
    { value: "", label: tr("Home", "হোম") }, { value: "products", label: tr("All products", "সব পণ্য") }, { value: "track", label: tr("Track order", "অর্ডার ট্র্যাক") }, { value: "account", label: tr("My account", "আমার অ্যাকাউন্ট") },
    ...db.categories.filter(c => !c.archivedAt).map(c => ({ value: `c/${c.id}`, label: `${tr("Category", "ক্যাটাগরি")}: ${bn ? c.nameBn : c.nameEn}` })),
    ...db.store.pages.map(p => ({ value: `pages/${p.slug}`, label: `${tr("Page", "পেজ")}: ${p.title}` })),
    ...POLICY_KINDS.map(k => ({ value: `policies/${k}`, label: `${tr("Policy", "নীতি")}: ${k}` })),
  ];
  const save = () => { try { run(d => saveMenusTx(d, menus)); toast(tr("Menus saved", "মেনু সেভ হয়েছে")); } catch (e) { toast(errorText(e), "error"); } };
  const List = ({ k, title }: { k: "header" | "footer"; title: string }) => {
    const items = menus[k];
    const set = (next: MenuItem[]) => setMenus({ ...menus, [k]: next });
    return (
      <Card title={title} actions={<Button size="sm" variant="secondary" icon="plus" disabled={!writable || items.length >= 8} onClick={() => set([...items, { id: `m_${Date.now().toString(36)}`, label: "", href: "products" }])}>{tr("Add link", "লিংক যোগ")}</Button>}>
        {items.length === 0 ? <p className="text-[13px] text-neutral-500">{tr("No links.", "কোনো লিংক নেই।")}</p> : (
          <ul className="space-y-3">
            {items.map((m, i) => (
              <li key={m.id} className="grid items-end gap-2 rounded-xl border border-neutral-200 p-3 sm:grid-cols-[1fr_1fr_1.3fr_auto]">
                <TextInput label={tr("Label", "লেবেল")} value={m.label} onChange={e => set(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <TextInput label={tr("Label (Bangla)", "লেবেল (বাংলা)")} value={m.labelBn ?? ""} onChange={e => set(items.map((x, j) => (j === i ? { ...x, labelBn: e.target.value } : x)))} />
                <Select label={tr("Goes to", "যাবে")} value={targets.some(t => t.value === m.href) ? m.href : ""} onChange={v => set(items.map((x, j) => (j === i ? { ...x, href: v } : x)))} options={targets} />
                <div className="flex gap-1">
                  <IconButton icon="arrowDown" label={tr("Move up", "ওপরে")} className="rotate-180" disabled={i === 0} onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set(n); }} />
                  <IconButton icon="trash" label={tr("Remove", "সরান")} onClick={() => set(items.filter((_, j) => j !== i))} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  };
  return (
    <div className="space-y-4">
      {List({ k: "header", title: tr("Header menu", "হেডার মেনু") })}
      {List({ k: "footer", title: tr("Footer links", "ফুটার লিংক") })}
      <div className="flex justify-end gap-2"><Button variant="secondary" disabled={!dirty} onClick={() => setMenus(db.store.menus)}>{tr("Discard", "বাতিল")}</Button><Button disabled={!writable || !dirty} onClick={save}>{tr("Save menus", "মেনু সেভ")}</Button></div>
    </div>
  );
}
