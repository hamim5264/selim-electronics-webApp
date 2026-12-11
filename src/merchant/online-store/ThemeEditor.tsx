// Full-screen theme editor (docs/phase-F §4.1): sections (add, reorder, hide, delete, settings), theme and colours,
// header and footer, phone/tablet/desktop preview, undo/redo, save draft, publish and version rollback.
// The preview renders the real store into an iframe so its breakpoints follow the device width, not the window.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { errorText, useShopRun } from "../../data/shop/actions";
import { publishTx, rollbackTx, saveDraftTx, visibleProducts } from "../../data/shop/storefront";
import { PALETTES, SECTION_TYPES, TEMPLATES, THEMES, applyPalette, applyTemplate, applyTheme, lookOf, newSection, themeMeta } from "../../data/shop/themes";
import { designIssues, designItems, type DesignKind } from "../../data/storeDesigns";
import { useShop } from "../../data/shop/store";
import type { SectionInstance, SectionType, ThemeDoc, ThemeKey, ThemeLook } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { StoreProvider } from "../../storefront/context";
import { StorefrontView } from "../../storefront/StorefrontApp";
import Button, { IconButton } from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { Textarea, useWritable } from "../kit";
import { DesignBadge, useDesignAccess } from "./designs";
import ThemeThumb from "../../storefront/ThemeThumb";

type Device = "phone" | "tablet" | "desktop";
const WIDTH: Record<Device, number> = { phone: 390, tablet: 768, desktop: 1280 };
const HISTORY = 50;
type Panel = "sections" | "templates" | "style" | "versions";

export default function ThemeEditor({ onClose }: { onClose: () => void }) {
  const { tr, bn, date } = useLocale();
  const { can, tenant } = useEntitlement();
  const writable = useWritable();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const store = useShop(d => d.store);
  const builder = can("storefront.builder");
  const access = useDesignAccess();
  const [doc, setDocState] = useState<ThemeDoc>(store.draft);
  const [past, setPast] = useState<ThemeDoc[]>([]);
  const [future, setFuture] = useState<ThemeDoc[]>([]);
  const [saved, setSaved] = useState<ThemeDoc>(store.draft);
  const [sel, setSel] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>("desktop");
  const [panel, setPanel] = useState<Panel>(builder ? "sections" : "style");
  const [adding, setAdding] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState("");
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");
  const dirty = JSON.stringify(doc) !== JSON.stringify(saved);

  const setDoc = (next: ThemeDoc) => { setPast(p => [...p, doc].slice(-HISTORY)); setFuture([]); setDocState(next); };
  const undo = () => { if (!past.length) return; setFuture(f => [doc, ...f]); setDocState(past[past.length - 1]); setPast(p => p.slice(0, -1)); };
  const redo = () => { if (!future.length) return; setPast(p => [...p, doc]); setDocState(future[0]); setFuture(f => f.slice(1)); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      e.preventDefault(); if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f);
  }, [dirty]);

  const save = () => { try { run((d, c) => saveDraftTx(d, doc, c)); setSaved(doc); toast(tr("Draft saved", "ড্রাফট সেভ হয়েছে")); } catch (e) { toast(errorText(e), "error"); } };
  const publish = () => {
    if (issues.length) { toast(issueText, "error"); return; }
    try { run((d, c) => publishTx(saveDraftTx(d, doc, c), c, note.trim() || undefined)); setSaved(doc); setPublishing(false); setNote(""); toast(tr("Published: your store is live", "প্রকাশিত: স্টোর লাইভ")); } catch (e) { toast(errorText(e), "error"); }
  };
  const restore = (id: string) => {
    try { const d = run((x, c) => rollbackTx(x, id, c)); setDoc(d.store.draft); setSaved(d.store.draft); toast(tr("Version restored and published", "ভার্সন ফিরিয়ে প্রকাশ করা হয়েছে")); } catch (e) { toast(errorText(e), "error"); }
  };
  const close = async () => {
    if (dirty && !(await confirm({ title: tr("Leave without saving?", "সেভ না করে বের হবেন?"), body: tr("Your unsaved changes to the store design will be lost.", "স্টোর ডিজাইনের সেভ না করা পরিবর্তন হারিয়ে যাবে।"), confirmLabel: tr("Leave", "বের হন"), cancelLabel: tr("Keep editing", "এডিট চালিয়ে যান"), tone: "danger" }))) return;
    onClose();
  };

  const upd = (id: string, f: (s: SectionInstance) => SectionInstance | null) => setDoc({ ...doc, home: doc.home.map(s => (s.id === id ? f(s) : s)).filter(Boolean) as SectionInstance[] });
  const move = (i: number, by: number) => { const h = [...doc.home]; const j = i + by; if (j < 0 || j >= h.length) return; [h[i], h[j]] = [h[j], h[i]]; setDoc({ ...doc, home: h }); };
  const add = (type: SectionType) => { const s = newSection(type, store.settings.logoText); setDoc({ ...doc, home: [...doc.home, s] }); setSel(s.id); setAdding(false); };
  const itemName = (kind: DesignKind, key: string) => { const i = designItems(kind).find(x => x.key === key); return i ? (bn ? i.nameBn : i.name) : key; };
  const lockedNote = (kind: DesignKind, key: string) => {
    if (access.can(kind, key)) return;
    const plans = access.plansFor(kind, key);
    toast(plans ? tr(`Preview only: ${itemName(kind, key)} comes with ${plans}. Upgrade to publish it.`, `শুধু প্রিভিউ: ${itemName(kind, key)} পাওয়া যায় ${plans} প্ল্যানে। প্রকাশ করতে আপগ্রেড করুন।`) : tr(`Preview only: ${itemName(kind, key)} isn't in your plan.`, `শুধু প্রিভিউ: ${itemName(kind, key)} আপনার প্ল্যানে নেই।`), "info");
  };
  const pickTheme = (k: ThemeKey) => { if (k === doc.themeKey) return; setDoc(applyTheme(doc, k)); lockedNote("theme", k); };
  const pickPalette = (k: string) => { if (k === doc.paletteKey) return; setDoc(applyPalette(doc, k)); lockedNote("palette", k); };
  const pickTemplate = async (k: string) => {
    if (!(await confirm({ title: tr(`Use the ${itemName("template", k)} template?`, `${itemName("template", k)} টেমপ্লেট ব্যবহার করবেন?`), body: tr("Your home page sections are replaced. Colours and the look stay, and nothing goes live until you publish.", "হোম পেজের সেকশন বদলে যাবে। রং ও লুক থাকবে, প্রকাশ না করা পর্যন্ত কিছুই লাইভ হবে না।"), confirmLabel: tr("Use template", "টেমপ্লেট ব্যবহার করুন") }))) return;
    setDoc(applyTemplate(doc, k, store.settings.logoText)); setSel(null); lockedNote("template", k);
  };
  const setLook = <K extends keyof ThemeLook>(k: K, v: ThemeLook[K]) => setDoc({ ...doc, look: { ...lookOf(doc), [k]: v } });
  const shown = <T extends { key: string }>(kind: DesignKind, list: T[], current?: string | null) => list.filter(i => access.rule(kind, i.key).status === "active" || i.key === current);
  const issues = designIssues(doc, access);
  const issueText = issues.length ? tr(`${issues.map(i => itemName(i.kind, i.key)).join(", ")} ${issues.length > 1 ? "aren't" : "isn't"} in your plan. Choose another, or upgrade, to publish.`, `${issues.map(i => itemName(i.kind, i.key)).join(", ")} আপনার প্ল্যানে নেই। প্রকাশ করতে অন্যটি বাছুন বা আপগ্রেড করুন।`) : "";
  const selected = doc.home.find(s => s.id === sel) ?? null;
  const label = (t: SectionType) => { const m = SECTION_TYPES.find(x => x.type === t)!; return bn ? m.bn : m.en; };

  const panels: { value: Panel; label: string }[] = [
    { value: "sections", label: tr("Sections", "সেকশন") }, { value: "templates", label: tr("Templates", "টেমপ্লেট") }, { value: "style", label: tr("Style", "স্টাইল") }, { value: "versions", label: tr("Versions", "ভার্সন") },
  ];
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-100">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-neutral-200 bg-white px-3">
        <IconButton icon="x" label={tr("Close editor", "এডিটর বন্ধ")} onClick={close} />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold">{tr("Theme editor", "থিম এডিটর")}</div>
          <div className="truncate text-[11.5px] text-neutral-500">{dirty ? tr("Unsaved changes", "সেভ হয়নি") : store.draftSavedAt ? `${tr("Saved", "সেভ হয়েছে")} ${date(store.draftSavedAt, true)}` : tr("No changes", "পরিবর্তন নেই")}</div>
        </div>
        <div className="mx-auto hidden md:block"><SegmentedControl size="sm" value={device} onChange={setDevice} options={[{ value: "phone", label: tr("Phone", "ফোন") }, { value: "tablet", label: tr("Tablet", "ট্যাবলেট") }, { value: "desktop", label: tr("Desktop", "ডেস্কটপ") }]} /></div>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <IconButton icon="undo" label={tr("Undo", "আনডু")} disabled={!past.length} onClick={undo} />
          <IconButton icon="rotateCcw" label={tr("Redo", "রিডু")} disabled={!future.length} onClick={redo} className="-scale-x-100" />
          <Button variant="secondary" size="sm" disabled={!writable || !dirty} onClick={save}>{tr("Save", "সেভ")}</Button>
          <Button size="sm" icon="globe" disabled={!writable} onClick={() => setPublishing(true)}>{tr("Publish", "প্রকাশ")}</Button>
        </div>
      </header>
      <div className="flex border-b border-neutral-200 bg-white md:hidden">
        {(["edit", "preview"] as const).map(p => <button key={p} onClick={() => setMobilePane(p)} className={`flex-1 border-b-2 py-2.5 text-[13px] font-semibold ${mobilePane === p ? "border-black" : "border-transparent text-neutral-500"}`}>{p === "edit" ? tr("Edit", "এডিট") : tr("Preview", "প্রিভিউ")}</button>)}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className={`${mobilePane === "edit" ? "flex" : "hidden"} w-full shrink-0 flex-col border-r border-neutral-200 bg-white md:flex md:w-[340px]`}>
          <div className="flex gap-1 border-b border-neutral-100 p-2">{panels.map(p => <button key={p.value} onClick={() => { setPanel(p.value); setSel(null); }} className={`flex-1 rounded-lg px-1 py-1.5 text-[12px] font-semibold ${panel === p.value ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{p.label}</button>)}</div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {issues.length > 0 && <div className="mb-3 flex gap-2 rounded-xl border border-neutral-300 bg-neutral-50 p-2.5 text-[12px] text-neutral-800"><Icon name="lock" size={14} className="mt-0.5 shrink-0" /><span>{issueText}</span></div>}
            {panel === "templates" && !builder && <UpgradeCard feature="storefront.builder" compact />}
            {panel === "templates" && builder && (
              <div className="space-y-2">
                <p className="px-1 pb-1 text-[12px] text-neutral-500">{tr("A template sets up the home page sections. Colours and the look stay.", "টেমপ্লেট হোম পেজের সেকশন সাজায়। রং ও লুক একই থাকে।")}</p>
                {shown("template", TEMPLATES, doc.templateKey).map(t => {
                  const r = access.rule("template", t.key);
                  const locked = !access.can("template", t.key);
                  const cur = doc.templateKey === t.key;
                  return (
                    <div key={t.key} className={`rounded-xl border p-3 ${cur ? "border-black ring-1 ring-black" : "border-neutral-200"}`}>
                      <div className="flex items-start justify-between gap-2"><span className="text-[13.5px] font-semibold">{bn ? t.nameBn : t.name}</span><DesignBadge locked={locked} badge={r.badge} hidden={r.status === "hidden"} /></div>
                      <p className="mt-0.5 text-[12px] text-neutral-500">{bn ? t.descriptionBn : t.description}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[11.5px] text-neutral-400">{tr(`${t.build("").length} sections`, `${t.build("").length}টি সেকশন`)}{locked && access.plansFor("template", t.key) ? ` · ${access.plansFor("template", t.key)}` : ""}</span>
                        {cur ? <span className="text-[12px] font-semibold">{tr("In use", "ব্যবহৃত")}</span> : <Button size="sm" variant="secondary" onClick={() => pickTemplate(t.key)}>{locked ? tr("Preview", "প্রিভিউ") : tr("Use", "ব্যবহার")}</Button>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {panel === "sections" && !builder && <UpgradeCard feature="storefront.builder" compact />}
            {panel === "sections" && builder && !selected && (
              <div className="space-y-1.5">
                <p className="px-1 pb-1 text-[12px] text-neutral-500">{tr("Home page sections, top to bottom.", "হোম পেজের সেকশন, ওপর থেকে নিচে।")}</p>
                {doc.home.map((s, i) => (
                  <div key={s.id} className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 ${s.hidden ? "border-dashed border-neutral-300 bg-neutral-50" : "border-neutral-200"}`}>
                    <button className="min-w-0 flex-1 truncate py-1 text-left text-[13px] font-medium" onClick={() => setSel(s.id)}>
                      <span className={s.hidden ? "text-neutral-400" : ""}>{label(s.type)}</span>
                      {typeof s.settings.title === "string" && s.settings.title && <span className="ml-1.5 text-[11.5px] font-normal text-neutral-400">{s.settings.title}</span>}
                    </button>
                    <IconButton icon="arrowDown" label={tr("Move up", "ওপরে")} className="rotate-180" disabled={i === 0} onClick={() => move(i, -1)} />
                    <IconButton icon="arrowDown" label={tr("Move down", "নিচে")} disabled={i === doc.home.length - 1} onClick={() => move(i, 1)} />
                    <IconButton icon={s.hidden ? "eye" : "minus"} label={s.hidden ? tr("Show", "দেখান") : tr("Hide", "লুকান")} onClick={() => upd(s.id, x => ({ ...x, hidden: !x.hidden }))} />
                  </div>
                ))}
                <Button variant="secondary" icon="plus" block onClick={() => setAdding(true)}>{tr("Add section", "সেকশন যোগ")}</Button>
              </div>
            )}
            {panel === "sections" && builder && selected && (
              <div>
                <button onClick={() => setSel(null)} className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={14} />{tr("All sections", "সব সেকশন")}</button>
                <h3 className="mb-3 text-[15px] font-bold">{label(selected.type)}</h3>
                <SectionForm s={selected} onChange={settings => upd(selected.id, x => ({ ...x, settings }))} />
                <div className="mt-5 flex gap-2 border-t border-neutral-100 pt-4">
                  <Button variant="secondary" size="sm" icon={selected.hidden ? "eye" : "minus"} onClick={() => upd(selected.id, x => ({ ...x, hidden: !x.hidden }))}>{selected.hidden ? tr("Show", "দেখান") : tr("Hide", "লুকান")}</Button>
                  <Button variant="ghost" size="sm" icon="trash" onClick={() => { upd(selected.id, () => null); setSel(null); }}>{tr("Delete section", "সেকশন মুছুন")}</Button>
                </div>
              </div>
            )}
            {panel === "style" && (
              <div className="space-y-5">
                {builder ? (
                  <div>
                    <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Theme", "থিম")}</div>
                    <div className="grid grid-cols-2 gap-2">{shown("theme", THEMES, doc.themeKey).map(t => {
                      const r = access.rule("theme", t.key);
                      const locked = !access.can("theme", t.key);
                      return (
                        <button key={t.key} onClick={() => pickTheme(t.key)} title={`${bn ? t.descriptionBn : t.description}${locked && access.plansFor("theme", t.key) ? ` (${access.plansFor("theme", t.key)})` : ""}`} className={`rounded-xl border p-1.5 text-left ${doc.themeKey === t.key ? "border-black ring-1 ring-black" : "border-neutral-200 hover:border-neutral-400"}`}>
                          <ThemeThumb t={t} />
                          <span className="mt-1.5 flex items-center justify-between gap-1 px-0.5"><span className="truncate text-[12.5px] font-semibold">{bn ? t.nameBn : t.name}</span><DesignBadge locked={locked} badge={r.badge} hidden={r.status === "hidden"} /></span>
                        </button>
                      );
                    })}</div>
                    <p className="mt-2 text-[11.5px] text-neutral-500">{bn ? themeMeta(doc.themeKey).descriptionBn : themeMeta(doc.themeKey).description}</p>
                  </div>
                ) : <p className="rounded-xl bg-neutral-50 p-3 text-[12.5px] text-neutral-600">{tr("Your plan lets you change the colours and text size. Themes, templates and sections need the store builder.", "আপনার প্ল্যানে রং ও লেখার আকার বদলানো যায়। থিম, টেমপ্লেট ও সেকশনের জন্য স্টোর বিল্ডার লাগবে।")}</p>}
                <div>
                  <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Colour palette", "রঙের প্যালেট")}</div>
                  <div className="grid grid-cols-4 gap-1.5">{shown("palette", PALETTES, doc.paletteKey).map(p => {
                    const locked = !access.can("palette", p.key);
                    return (
                      <button key={p.key} onClick={() => pickPalette(p.key)} title={`${bn ? p.nameBn : p.name}${locked && access.plansFor("palette", p.key) ? ` (${access.plansFor("palette", p.key)})` : ""}`} aria-label={bn ? p.nameBn : p.name} className={`relative rounded-lg border p-1 ${doc.paletteKey === p.key ? "border-black ring-1 ring-black" : "border-neutral-200 hover:border-neutral-400"}`}>
                        <span className="flex h-7 overflow-hidden rounded-md ring-1 ring-black/10">{[p.colors.primary, p.colors.accent, p.colors.bg, p.colors.text].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
                        <span className="mt-0.5 block truncate text-[10.5px] font-medium">{bn ? p.nameBn : p.name}</span>
                        {locked && <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-black text-white"><Icon name="lock" size={9} /></span>}
                      </button>
                    );
                  })}</div>
                  {!doc.paletteKey && <p className="mt-1.5 text-[11.5px] text-neutral-500">{tr("Using your own colours.", "নিজের বাছাই করা রং ব্যবহার হচ্ছে।")}</p>}
                </div>
                <div>
                  <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Your own colours", "নিজের রং")}</div>
                  <div className="grid grid-cols-2 gap-2">
                    {([["primary", tr("Main", "প্রধান")], ["accent", tr("Accent", "অ্যাকসেন্ট")], ["bg", tr("Background", "ব্যাকগ্রাউন্ড")], ["text", tr("Text", "লেখা")]] as const).map(([k, l]) => (
                      <label key={k} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2 text-[12.5px]">
                        <input type="color" value={doc.tokens[k]} onChange={e => setDoc({ ...doc, tokens: { ...doc.tokens, [k]: e.target.value }, paletteKey: null })} className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" />
                        <span className="min-w-0"><span className="block font-medium">{l}</span><span className="block font-mono text-[11px] text-neutral-500">{doc.tokens[k]}</span></span>
                      </label>
                    ))}
                  </div>
                  <button className="mt-2 text-[12px] font-semibold underline" onClick={() => { const m = themeMeta(doc.themeKey); setDoc({ ...doc, tokens: { ...m.tokens }, paletteKey: m.palette }); }}>{tr("Reset to theme colours", "থিমের রঙে ফেরান")}</button>
                </div>
                <label className="block text-[12.5px]"><span className="mb-1 flex justify-between font-semibold"><span>{tr("Corner roundness", "কোণের গোলাকৃতি")}</span><span className="text-neutral-500">{doc.tokens.radius}px</span></span><input type="range" min={0} max={24} value={doc.tokens.radius} onChange={e => setDoc({ ...doc, tokens: { ...doc.tokens, radius: Number(e.target.value) } })} className="w-full accent-black" /></label>
                <label className="block text-[12.5px]"><span className="mb-1 flex justify-between font-semibold"><span>{tr("Text size", "লেখার আকার")}</span><span className="text-neutral-500">{Math.round(doc.tokens.fontScale * 100)}%</span></span><input type="range" min={90} max={115} value={Math.round(doc.tokens.fontScale * 100)} onChange={e => setDoc({ ...doc, tokens: { ...doc.tokens, fontScale: Number(e.target.value) / 100 } })} className="w-full accent-black" /></label>
                {builder && (
                  <>
                    <div className="space-y-3 border-t border-neutral-100 pt-4">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Fine-tune the look", "লুক ঠিক করুন")}</div>
                      <div className="grid grid-cols-2 gap-2">
                        <Select label={tr("Font", "ফন্ট")} value={lookOf(doc).font} onChange={v => setLook("font", v as ThemeLook["font"])} options={[{ value: "sans", label: tr("Modern", "আধুনিক") }, { value: "serif", label: tr("Classic serif", "ক্লাসিক সেরিফ") }, { value: "rounded", label: tr("Rounded", "গোলাকার") }]} />
                        <Select label={tr("Cards", "কার্ড")} value={lookOf(doc).card} onChange={v => setLook("card", v as ThemeLook["card"])} options={[{ value: "border", label: tr("Outlined", "বর্ডার") }, { value: "shadow", label: tr("Shadow", "ছায়া") }, { value: "flat", label: tr("Flat", "সমতল") }]} />
                        <Select label={tr("Buttons", "বাটন")} value={lookOf(doc).button} onChange={v => setLook("button", v as ThemeLook["button"])} options={[{ value: "solid", label: tr("Solid", "ভরাট") }, { value: "pill", label: tr("Pill", "পিল") }, { value: "outline", label: tr("Outline", "আউটলাইন") }]} />
                        <Select label={tr("Header", "হেডার")} value={lookOf(doc).header} onChange={v => setLook("header", v as ThemeLook["header"])} options={[{ value: "classic", label: tr("Classic", "ক্লাসিক") }, { value: "centered", label: tr("Centred logo", "মাঝে লোগো") }, { value: "dark", label: tr("Coloured", "রঙিন") }]} />
                      </div>
                    </div>
                    <div className="space-y-3 border-t border-neutral-100 pt-4">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Header", "হেডার")}</div>
                      <label className="block text-[12.5px]"><span className="mb-1 flex justify-between font-semibold"><span>{tr("Logo size", "লোগোর আকার")}</span><span className="text-neutral-500">{doc.header.logoSize}</span></span><input type="range" min={20} max={40} value={doc.header.logoSize} onChange={e => setDoc({ ...doc, header: { ...doc.header, logoSize: Number(e.target.value) } })} className="w-full accent-black" /></label>
                      <Toggle checked={doc.header.search} onChange={v => setDoc({ ...doc, header: { ...doc.header, search: v } })} label={tr("Search box", "সার্চ বক্স")} />
                      <Toggle checked={doc.header.sticky} onChange={v => setDoc({ ...doc, header: { ...doc.header, sticky: v } })} label={tr("Stick to the top", "ওপরে আটকে থাকবে")} />
                    </div>
                    <div className="space-y-3 border-t border-neutral-100 pt-4">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Footer", "ফুটার")}</div>
                      <Textarea label={tr("About the shop", "দোকান সম্পর্কে")} value={doc.footer.about} onChange={v => setDoc({ ...doc, footer: { ...doc.footer, about: v } })} />
                      <TextInput label={tr("Address", "ঠিকানা")} value={doc.footer.address} onChange={e => setDoc({ ...doc, footer: { ...doc.footer, address: e.target.value } })} />
                      <TextInput label={tr("Copyright line", "কপিরাইট লাইন")} value={doc.footer.copyright} onChange={e => setDoc({ ...doc, footer: { ...doc.footer, copyright: e.target.value } })} />
                      <Toggle checked={doc.footer.showPayments} onChange={v => setDoc({ ...doc, footer: { ...doc.footer, showPayments: v } })} label={tr("Payment badges", "পেমেন্ট ব্যাজ")} />
                    </div>
                  </>
                )}
              </div>
            )}
            {panel === "versions" && (
              <div className="space-y-2">
                <p className="px-1 text-[12px] text-neutral-500">{tr("Each publish is kept (the last 20). Restoring publishes that version again.", "প্রতিটি প্রকাশ রাখা হয় (শেষ ২০টি)। ফেরালে সেই ভার্সন আবার প্রকাশ হবে।")}</p>
                {store.versions.length === 0 && <p className="p-4 text-center text-[13px] text-neutral-500">{tr("Nothing published yet.", "এখনো কিছু প্রকাশ হয়নি।")}</p>}
                {store.versions.map((v, i) => (
                  <div key={v.id} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2.5">
                    <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold">{v.note || tr("Published", "প্রকাশিত")}</div><div className="text-[11.5px] text-neutral-500">{date(v.at, true)} · {themeMeta(v.doc.themeKey).name}{i === 0 ? ` · ${tr("live", "লাইভ")}` : ""}</div></div>
                    {i > 0 && <Button size="sm" variant="secondary" disabled={!writable} onClick={async () => { if (await confirm({ title: tr("Restore this version?", "এই ভার্সন ফেরাবেন?"), body: tr("It is published straight away and replaces what your store shows now.", "এটি সাথে সাথে প্রকাশ হবে এবং স্টোরে এখন যা দেখা যাচ্ছে তার জায়গা নেবে।"), confirmLabel: tr("Restore and publish", "ফিরিয়ে প্রকাশ করুন") })) restore(v.id); }}>{tr("Restore", "ফেরান")}</Button>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
        <main className={`${mobilePane === "preview" ? "flex" : "hidden"} min-w-0 flex-1 md:flex`}>
          <Preview slug={tenant.slug} theme={doc} device={device} />
        </main>
      </div>
      <Dialog open={adding} onClose={() => setAdding(false)} title={tr("Add a section", "সেকশন যোগ করুন")}>
        <div className="grid gap-2 sm:grid-cols-2">{SECTION_TYPES.map(t => <button key={t.type} onClick={() => add(t.type)} className="rounded-xl border border-neutral-200 p-3 text-left text-[13.5px] font-semibold hover:border-black">{bn ? t.bn : t.en}</button>)}</div>
      </Dialog>
      <Dialog open={publishing} onClose={() => setPublishing(false)} title={tr("Publish your store", "স্টোর প্রকাশ করুন")}
        footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setPublishing(false)}>{tr("Cancel", "বাতিল")}</Button><Button icon="globe" disabled={issues.length > 0} onClick={publish}>{tr("Publish now", "এখনই প্রকাশ")}</Button></div>}>
        {issues.length > 0 && <div className="mb-3 flex gap-2 rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-[13px] text-neutral-800"><Icon name="lock" size={15} className="mt-0.5 shrink-0" /><span>{issueText}</span></div>}
        <p className="mb-3 text-[13.5px] text-neutral-600">{tr("Customers will see these changes right away. The previous version is kept so you can restore it.", "গ্রাহকেরা সঙ্গে সঙ্গে পরিবর্তন দেখবেন। আগের ভার্সন রাখা থাকবে।")}</p>
        <TextInput label={tr("What changed? (optional)", "কী বদলেছে? (ঐচ্ছিক)")} value={note} onChange={e => setNote(e.target.value)} placeholder={tr("Eid banner", "ঈদের ব্যানার")} />
      </Dialog>
    </div>
  );
}

// ── section settings form ───────────────────────────────────────────────────────
function SectionForm({ s, onChange }: { s: SectionInstance; onChange: (settings: Record<string, unknown>) => void }) {
  const { tr, bn } = useLocale();
  const db = useShop(d => d);
  const v = s.settings;
  const set = (k: string, val: unknown) => onChange({ ...v, [k]: val });
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const T = (k: string, l: string, long = false) => (long ? <Textarea key={k} label={l} value={str(k)} onChange={x => set(k, x)} /> : <TextInput key={k} label={l} value={str(k)} onChange={e => set(k, e.target.value)} />);
  const bi = (k: string, l: string, long = false) => [T(k, l, long), T(`${k}Bn`, `${l} (${tr("Bangla", "বাংলা")})`, long)];
  const ids = Array.isArray(v.ids) ? (v.ids as string[]) : [];
  const pick = (all: { id: string; label: string }[], hint: string) => (
    <div>
      <div className="mb-1 text-[12.5px] font-semibold">{hint}</div>
      <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-xl border border-neutral-200 p-1.5">
        {all.map(o => <label key={o.id} className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] hover:bg-neutral-50"><input type="checkbox" checked={ids.includes(o.id)} onChange={e => set("ids", e.target.checked ? [...ids, o.id] : ids.filter(x => x !== o.id))} />{o.label}</label>)}
      </div>
      <p className="mt-1 text-[11.5px] text-neutral-500">{tr("None ticked = show all.", "কিছু না বাছলে সব দেখাবে।")}</p>
    </div>
  );
  const cats = db.categories.filter(c => !c.archivedAt).map(c => ({ id: c.id, label: bn ? c.nameBn : c.nameEn }));
  const fields: React.ReactNode[] = [];
  switch (s.type) {
    case "announcement":
      fields.push(...bi("text", tr("Message", "বার্তা")), T("link", tr("Link (e.g. products)", "লিংক (যেমন products)")));
      fields.push(<div key="c" className="flex gap-3">{(["bg", "fg"] as const).map(k => <label key={k} className="flex items-center gap-2 text-[12.5px] font-semibold"><input type="color" value={str(k) || "#000000"} onChange={e => set(k, e.target.value)} className="h-7 w-7 rounded border-0 p-0" />{k === "bg" ? tr("Background", "ব্যাকগ্রাউন্ড") : tr("Text", "লেখা")}</label>)}</div>);
      break;
    case "hero":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), ...bi("sub", tr("Subheading", "উপ-শিরোনাম"), true), ...bi("button", tr("Button text", "বাটনের লেখা")), T("href", tr("Button link", "বাটনের লিংক")), T("image", tr("Image URL (optional)", "ছবির URL (ঐচ্ছিক)")));
      fields.push(<Toggle key="dark" checked={v.dark !== false} onChange={x => set("dark", x)} label={tr("Dark background", "গাঢ় ব্যাকগ্রাউন্ড")} />);
      if (str("image")) fields.push(<label key="ov" className="block text-[12.5px] font-semibold">{tr("Image darkening", "ছবি গাঢ় করা")} {String(v.overlay ?? 40)}%<input type="range" min={0} max={80} value={Number(v.overlay ?? 40)} onChange={e => set("overlay", Number(e.target.value))} className="w-full accent-black" /></label>);
      break;
    case "categories":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), pick(cats, tr("Categories", "ক্যাটাগরি")));
      fields.push(<Select key="st" label={tr("Style", "স্টাইল")} value={str("style") || "card"} onChange={x => set("style", x)} options={[{ value: "card", label: tr("Cards", "কার্ড") }, { value: "circle", label: tr("Circles", "বৃত্ত") }]} />);
      fields.push(<Select key="co" label={tr("Columns on desktop", "ডেস্কটপে কলাম")} value={String(v.columns ?? 4)} onChange={x => set("columns", Number(x))} options={["4", "5", "6"].map(n => ({ value: n, label: n }))} />);
      break;
    case "products": {
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      fields.push(<Select key="src" label={tr("Which products", "কোন পণ্য")} value={str("source") || "featured"} onChange={x => set("source", x)} options={[{ value: "featured", label: tr("Featured (discounts first)", "বাছাই (ছাড় আগে)") }, { value: "new", label: tr("Newest", "নতুন") }, { value: "best", label: tr("Best sellers", "বেশি বিক্রিত") }, { value: "category", label: tr("One category", "একটি ক্যাটাগরি") }, { value: "manual", label: tr("Pick by hand", "নিজে বাছাই") }]} />);
      if (str("source") === "category") fields.push(<Select key="cat" label={tr("Category", "ক্যাটাগরি")} value={str("categoryId")} onChange={x => set("categoryId", x)} options={[{ value: "", label: tr("Choose", "বাছুন") }, ...cats.map(c => ({ value: c.id, label: c.label }))]} />);
      if (str("source") === "manual") fields.push(pick(visibleProducts(db).map(p => ({ id: p.id, label: bn && p.nameBn ? p.nameBn : p.nameEn })), tr("Products", "পণ্য")));
      fields.push(<Select key="n" label={tr("How many", "কতগুলো")} value={String(v.count ?? 8)} onChange={x => set("count", Number(x))} options={["4", "5", "8", "10", "12"].map(n => ({ value: n, label: n }))} />);
      fields.push(<Toggle key="add" checked={v.showAdd !== false} onChange={x => set("showAdd", x)} label={tr("Show “Add to cart”", "“কার্টে যোগ” দেখান")} />);
      break;
    }
    case "flash_sale":
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      fields.push(<TextInput key="end" type="datetime-local" label={tr("Ends at (empty = midnight today)", "শেষ সময় (খালি = আজ মধ্যরাত)")} value={str("endsAt").slice(0, 16)} onChange={e => set("endsAt", e.target.value ? new Date(e.target.value).toISOString() : "")} />);
      fields.push(<Select key="n" label={tr("How many", "কতগুলো")} value={String(v.count ?? 4)} onChange={x => set("count", Number(x))} options={["4", "8"].map(n => ({ value: n, label: n }))} />);
      fields.push(<p key="h" className="text-[11.5px] text-neutral-500">{tr("Shows products that have a crossed-out MRP.", "যেসব পণ্যে MRP কাটা আছে সেগুলো দেখায়।")}</p>);
      break;
    case "brands":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), pick(db.brands.map(b => ({ id: b.id, label: b.name })), tr("Brands", "ব্র্যান্ড")));
      break;
    case "image_text":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), ...bi("text", tr("Text", "লেখা"), true), T("image", tr("Image URL", "ছবির URL")));
      fields.push(<Select key="l" label={tr("Image side", "ছবির পাশ")} value={str("layout") || "left"} onChange={x => set("layout", x)} options={[{ value: "left", label: tr("Left", "বামে") }, { value: "right", label: tr("Right", "ডানে") }]} />);
      break;
    case "testimonials": {
      const quotes = Array.isArray(v.quotes) ? (v.quotes as { name: string; text: string }[]) : [];
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      quotes.forEach((q, i) => fields.push(
        <div key={`q${i}`} className="space-y-2 rounded-xl border border-neutral-200 p-2.5">
          <TextInput label={tr("Name", "নাম")} value={q.name} onChange={e => set("quotes", quotes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <Textarea label={tr("Quote", "মতামত")} value={q.text} onChange={t => set("quotes", quotes.map((x, j) => (j === i ? { ...x, text: t } : x)))} />
          <button className="text-[12px] font-semibold underline" onClick={() => set("quotes", quotes.filter((_, j) => j !== i))}>{tr("Remove", "সরান")}</button>
        </div>,
      ));
      if (quotes.length < 6) fields.push(<Button key="add" size="sm" variant="secondary" icon="plus" onClick={() => set("quotes", [...quotes, { name: "", text: "" }])}>{tr("Add quote", "মতামত যোগ")}</Button>);
      break;
    }
    case "trust": {
      const items = Array.isArray(v.items) ? (v.items as string[]) : [];
      const all = [["cod", tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")], ["delivery", tr("Fast delivery", "দ্রুত ডেলিভারি")], ["warranty", tr("Genuine products", "আসল পণ্য")], ["returns", tr("Easy returns", "সহজ ফেরত")]];
      fields.push(<div key="t" className="space-y-1">{all.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={items.includes(k)} onChange={e => set("items", e.target.checked ? all.map(a => a[0]).filter(x => x === k || items.includes(x)) : items.filter(x => x !== k))} />{l}</label>)}</div>);
      break;
    }
    case "whatsapp":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), ...bi("text", tr("Text", "লেখা")), T("message", tr("Pre-filled message", "আগে লেখা বার্তা")));
      if (!db.store.settings.whatsapp) fields.push(<p key="w" className="text-[11.5px] text-neutral-500">{tr("Add a WhatsApp number in Settings, or this section stays hidden.", "সেটিংসে হোয়াটসঅ্যাপ নম্বর দিন, না হলে এই সেকশন লুকানো থাকবে।")}</p>);
      break;
    case "newsletter":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), T("text", tr("Text", "লেখা")));
      break;
  }
  return <div className="space-y-3">{fields}</div>;
}

// ── preview: the real store inside an iframe, scaled to fit ─────────────────────
function Preview({ slug, theme, device }: { slug: string; theme: ThemeDoc; device: Device }) {
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const f = frame.current; if (!f) return;
    const mount = () => {
      const doc = f.contentDocument; if (!doc) return;
      doc.head.innerHTML = "";
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(n => doc.head.appendChild(n.cloneNode(true)));
      doc.body.style.margin = "0";
      setBody(doc.body);
    };
    if (f.contentDocument?.readyState === "complete") mount();
    f.addEventListener("load", mount);
    return () => f.removeEventListener("load", mount);
  }, []);
  // keep the iframe's styles in step with the app's (Vite injects style tags on hot reload)
  useEffect(() => {
    if (!body) return;
    const mo = new MutationObserver(() => {
      const doc = frame.current?.contentDocument; if (!doc) return;
      doc.head.innerHTML = "";
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(n => doc.head.appendChild(n.cloneNode(true)));
    });
    mo.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [body]);
  const width = WIDTH[device];
  const pad = 32;
  const scale = Math.min(1, (box.w - pad) / width);
  const height = Math.max(400, (box.h - pad) / scale);
  return (
    <div ref={wrap} className="relative h-full w-full overflow-hidden">
      <div className="absolute left-1/2 top-4 origin-top overflow-hidden rounded-xl bg-white shadow-[0_10px_40px_-12px_rgba(0,0,0,0.25)] ring-1 ring-black/10" style={{ width, height, transform: `translateX(-50%) scale(${scale})` }}>
        <iframe ref={frame} title="Store preview" className="h-full w-full border-0" />
        {body && createPortal(
          <StoreProvider slug={slug} theme={theme} preview>
            <StorefrontView segments={[]} />
          </StoreProvider>,
          body,
        )}
      </div>
    </div>
  );
}
