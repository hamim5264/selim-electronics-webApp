"use client";
// Sections for businesses that show rather than ship: listings, services, packages, menus, galleries, questions, and the
// form people ask through. Lists the shop hasn't filled in never reach here (sections.tsx).
import { useState } from "react";
import type { PublicProduct } from "@devengine/contracts/storefront";
import type { SectionItem } from "@devengine/core/storefront";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { A, Price, ProductImage, field, nameOf, telLink, waLink } from "./parts";
import { Band, arr, str, useBi, type S } from "./settings";
import { newId, useStore } from "./store";

const items = (s: S) => arr<SectionItem>(s, "items").filter(i => i && (i.name || i.text || i.image));
const lines = (t: string) => t.split("\n").map(x => x.trim()).filter(Boolean);
const round = "rounded-[calc(var(--sf-radius)*1.25)]";
const cols = (n: number) => (n === 2 || n === 4 ? (n === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2") : n === 1 ? "" : "sm:grid-cols-2 lg:grid-cols-3");

/** "Ask about this": to the form on this page, or to WhatsApp or the phone where there is none. */
function Ask({ about, label, className }: { about: string; label: string; className: string }) {
  const { info: { theme, settings }, setAsking } = useStore(), { tr } = useLocale();
  if (theme.home.some(x => x.type === "enquiry" && !x.hidden)) return <A to="#enquiry" onClick={() => setAsking(about)} className={className}>{label}</A>;
  if (settings.whatsapp) return <a href={waLink(settings.whatsapp, tr(`Hi! I want to know about: ${about}`, `হ্যালো! এটি সম্পর্কে জানতে চাই: ${about}`))} target="_blank" rel="noreferrer" className={className}>{label}</a>;
  return settings.phone ? <a href={telLink(settings.phone)} className={className}>{label}</a> : null;
}
/** A picture the shop uploaded, or a quiet tile with the first letter. */
function Picture({ i, name, className = "" }: { i: SectionItem; name: string; className?: string }) {
  return i.image ? <img src={i.image} alt={name} loading="lazy" decoding="async" className={`h-full w-full object-cover ${className}`} />
    : <span aria-hidden className="sf-head grid h-full w-full place-items-center bg-[color-mix(in_srgb,var(--sf-primary)_12%,white)] text-[3em] text-[color-mix(in_srgb,var(--sf-primary)_55%,white)]">{i.icon ? <Icon name={i.icon} size={60} stroke={1.1} /> : [...name][0] ?? ""}</span>;
}

export function Features({ s }: { s: S }) {
  const bi = useBi(), list = items(s), dark = str(s, "tone") === "dark";
  return (
    <Band tone={str(s, "tone")} title={bi(s, "title")}>
      <ul className={`sf-group grid gap-x-8 gap-y-9 ${cols(list.length)}`}>{list.map((i, k) => (
        <li key={k} className={`sf-in border-t-2 pt-5 ${dark ? "border-white/25" : "border-[color-mix(in_srgb,var(--sf-primary)_22%,transparent)]"}`}>
          <Icon name={i.icon || "check"} size={26} stroke={1.5} className={dark ? "text-[color-mix(in_srgb,var(--sf-accent)_60%,white)]" : "text-[var(--sf-accent-ink)]"} />
          <h3 className="mt-3 text-[1.08em] font-semibold">{bi(i, "name")}</h3>
          <p className={`mt-1 text-[0.94em] leading-relaxed ${dark ? "text-white/80" : "opacity-75"}`}>{bi(i, "text")}</p>
        </li>
      ))}</ul>
    </Band>
  );
}

export function Listings({ s }: { s: S }) {
  const bi = useBi(), list = items(s), layout = str(s, "layout"), ask = bi(s, "ask"), { tr } = useLocale();
  const people = layout === "people", wide = layout === "wide";
  const card = (i: SectionItem, k: number) => {
    const name = bi(i, "name"), facts = lines(bi(i, "text"));
    return (
      <li key={k} className={`${layout === "rail" ? "" : "sf-in"} group flex min-w-0 flex-col ${wide ? "" : `sf-card ${round} border border-black/5 bg-white text-black`} overflow-clip`}>
        <div className={`relative overflow-clip ${wide ? `${round} aspect-[16/10]` : people ? "aspect-[4/4.4]" : "aspect-[4/3]"}`}>
          <Picture i={i} name={name} className="transition-transform duration-700 group-hover:scale-[1.04]" />
          {i.tag && <span className="absolute left-3 top-3 rounded-full bg-[var(--sf-primary)] px-3 py-1 text-[0.76em] font-semibold text-white">{i.tag}</span>}
        </div>
        <div className={`flex flex-1 flex-col ${wide ? "pt-4" : "p-4 sm:p-5"}`}>
          <h3 className={`sf-head font-semibold leading-snug ${wide ? "text-[1.4em]" : "text-[1.12em]"}`}>{name}</h3>
          {facts.length > 0 && <p className={`mt-1.5 whitespace-pre-line text-[0.9em] leading-relaxed ${wide ? "opacity-75" : "text-neutral-600"}`}>{facts.join("\n")}</p>}
          {i.price && <p className="mt-2.5 text-[1.08em] font-bold text-[var(--sf-accent-ink)]">{i.price}</p>}
          <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1 pt-3.5 text-[0.9em] font-semibold">
            {ask && <Ask about={name} label={ask} className="underline decoration-[var(--sf-accent)] decoration-2 underline-offset-[5px] hover:decoration-4" />}
            {i.link && <A to={i.link} className="underline-offset-4 hover:underline">{tr("Details", "বিস্তারিত")}</A>}
          </div>
        </div>
      </li>
    );
  };
  return (
    <Band tone={str(s, "tone")} title={bi(s, "title")}>
      {layout === "rail" ? <div className="sf-in"><ul tabIndex={0} aria-label={bi(s, "title")} className="sf-rail" style={{ ["--sf-rail" as string]: "minmax(min(78vw, 340px), 1fr)" }}>{list.map(card)}</ul></div>
        : <ul className={`sf-group grid ${wide ? "items-start gap-x-7 gap-y-11 md:grid-cols-2 md:[&>*:nth-child(even)]:mt-16" : people ? "grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4" : `gap-5 sm:grid-cols-2 ${list.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}`}>{list.map(card)}</ul>}
    </Band>
  );
}

export function Gallery({ s }: { s: S }) {
  const bi = useBi(), list = items(s).filter(i => i.image);
  return (
    <Band title={bi(s, "title")}>
      <ul className="sf-group grid auto-rows-[38vw] grid-cols-2 gap-2.5 sm:auto-rows-[210px] sm:grid-cols-4 sm:gap-3">{list.map((i, k) => (
        <li key={k} className={`sf-in group relative overflow-clip ${round} ${k % 7 === 0 ? "col-span-2 row-span-2" : k % 7 === 5 ? "sm:col-span-2" : ""}`}>
          <img src={i.image} alt={bi(i, "name")} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
          {bi(i, "name") && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 pt-8 text-[0.85em] font-medium text-white">{bi(i, "name")}</span>}
        </li>
      ))}</ul>
    </Band>
  );
}

export function Stats({ s }: { s: S }) {
  const bi = useBi(), list = items(s), dark = str(s, "tone") === "dark";
  return (
    <Band tone={str(s, "tone")} title={bi(s, "title")}>
      <dl className="sf-group grid grid-cols-2 gap-x-6 gap-y-9 lg:flex lg:justify-between">{list.map((i, k) => (
        <div key={k} className="sf-in flex flex-col-reverse justify-end">
          <dt className={`mt-1.5 max-w-[22ch] text-[0.92em] ${dark ? "text-white/80" : "opacity-75"}`}>{bi(i, "text")}</dt>
          <dd className={`sf-head text-[clamp(2.2em,5.2vw,3.6em)] font-bold leading-none tracking-[-0.03em] ${dark ? "" : "text-[var(--sf-primary)]"}`}>{bi(i, "name")}</dd>
        </div>
      ))}</dl>
    </Band>
  );
}

export function Steps({ s }: { s: S }) {
  const bi = useBi(), { num } = useLocale(), list = items(s);
  return (
    <Band tone="tint" title={bi(s, "title")}>
      <ol className={`sf-group grid gap-7 ${cols(list.length)}`}>{list.map((i, k) => (
        <li key={k} className="sf-in flex gap-4 lg:block">
          <span className="sf-head grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--sf-primary)] text-[1.05em] font-bold text-white">{num(k + 1)}</span>
          <div><h3 className="text-[1.08em] font-semibold lg:mt-4">{bi(i, "name")}</h3><p className="mt-1 text-[0.94em] leading-relaxed opacity-75">{bi(i, "text")}</p></div>
        </li>
      ))}</ol>
    </Band>
  );
}

export function Pricing({ s }: { s: S }) {
  const bi = useBi(), list = items(s), button = bi(s, "button");
  return (
    <Band title={bi(s, "title")}>
      <ul className={`sf-group grid items-start gap-4 ${cols(list.length)}`}>{list.map((i, k) => {
        const name = bi(i, "name"), top = !!i.tag;
        return (
          <li key={k} className={`sf-in sf-card flex h-full flex-col border p-6 ${round} ${top ? "border-[var(--sf-primary)] bg-[var(--sf-primary)]! text-white" : "border-black/10 bg-white text-black"}`}>
            <div className="flex items-center justify-between gap-3"><h3 className="text-[1.05em] font-semibold">{name}</h3>{i.tag && <span className="rounded-full bg-white px-2.5 py-0.5 text-[0.75em] font-semibold text-black">{i.tag}</span>}</div>
            {i.price && <p className="sf-head mt-3 text-[1.9em] font-bold leading-tight tracking-tight">{i.price}</p>}
            <ul className={`mb-6 mt-4 space-y-2 text-[0.92em] ${top ? "text-white/90" : "text-neutral-700"}`}>{lines(bi(i, "text")).map(x => <li key={x} className="flex gap-2.5"><Icon name="check" size={16} stroke={2.2} className="mt-1 shrink-0" />{x}</li>)}</ul>
            {button && <Ask about={name} label={button} className={`sf-btn mt-auto rounded-[var(--sf-radius)] px-4 py-3 text-center text-[0.92em] font-semibold ${top ? "bg-white text-black" : "border border-[var(--sf-primary)] text-[var(--sf-primary)]"}`} />}
          </li>
        );
      })}</ul>
    </Band>
  );
}

export function Faq({ s }: { s: S }) {
  const bi = useBi();
  return (
    <Band title={bi(s, "title")}>
      <div className="sf-faq max-w-3xl divide-y divide-current/15 border-y border-current/15">{items(s).map((i, k) => (
        <details key={k} className="sf-in group"><summary className="flex items-center justify-between gap-4 py-4 text-[1.02em] font-semibold">{bi(i, "name")}<Icon name="plus" size={18} className="sf-mark shrink-0" /></summary><p className="whitespace-pre-line pb-5 pr-8 leading-relaxed opacity-80">{bi(i, "text")}</p></details>
      ))}</div>
    </Band>
  );
}

/** Real products as a menu: by category, name and price on one line. */
export function Menu({ s, list }: { s: S; list: PublicProduct[] }) {
  const { info, addToCart } = useStore(), { bn, tr } = useLocale(), bi = useBi();
  if (!list.length) return arr(s, "items").length ? <MenuExample s={s} /> : null;
  const groups = [...info.categories.filter(c => list.some(p => p.categoryId === c.id)).map(c => ({ key: c.id, name: bn ? c.nameBn : c.nameEn, list: list.filter(p => p.categoryId === c.id) })), { key: "", name: "", list: list.filter(p => !info.categories.some(c => c.id === p.categoryId)) }].filter(g => g.list.length);
  return (
    <Band tone="tint" title={bi(s, "title")}>
      <div className="gap-x-12 md:columns-2">{groups.map(g => (
        <div key={g.key} className="sf-in mb-9 break-inside-avoid-column">
          {g.name && <h3 className="sf-head mb-2 text-[1.25em] font-semibold text-[var(--sf-accent-ink)]">{g.name}</h3>}
          <ul>{g.list.map(p => {
            const name = nameOf(p, bn), out = p.stock.state === "out";
            return (
              <li key={p.id} className="flex break-inside-avoid items-center gap-3.5 border-b border-current/10 py-3">
                <A to={`p/${p.slug}`} className="h-14 w-14 shrink-0 overflow-clip rounded-[var(--sf-radius)]"><ProductImage img={p.img} name={name} sizes="56px" /></A>
                <A to={`p/${p.slug}`} className="min-w-0 flex-1 font-semibold leading-snug hover:underline">{name}{out && <span className="block text-[0.82em] font-medium opacity-70">{tr("Finished for now", "আপাতত শেষ")}</span>}</A>
                <Price p={p} />
                {p.hasVariants ? <A to={`p/${p.slug}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-current/25"><Icon name="chevronRight" size={16} /><span className="sr-only">{tr("Choose options", "অপশন বাছুন")}</span></A>
                  : <button disabled={out} onClick={() => addToCart({ id: p.id, price: p.price.min, title: p.nameEn })} aria-label={tr(`Add ${name}`, `${name} যোগ করুন`)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--sf-primary)] text-white disabled:opacity-35"><Icon name="plus" size={16} stroke={2} /></button>}
              </li>
            );
          })}</ul>
        </div>
      ))}</div>
    </Band>
  );
}
function MenuExample({ s }: { s: S }) {
  const bi = useBi();
  return <Band tone="tint" title={bi(s, "title")}><ul className="gap-x-12 md:columns-2">{items(s).map((i, k) => <li key={k} className="flex items-baseline gap-3 border-b border-current/10 py-3.5 font-semibold"><span className="flex-1">{bi(i, "name")}</span>{i.price}</li>)}</ul></Band>;
}

export function Enquiry({ s }: { s: S }) {
  const { info, client, preview, asking, setAsking, fail } = useStore(), { tr, bn } = useLocale(), bi = useBi();
  const [id, setId] = useState(newId), [f, setF] = useState({ name: "", phone: "", topic: "", date: "", message: "", site: "" }), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [wrong, setWrong] = useState("");
  const { phone, whatsapp } = info.settings, topics = lines(bi(s, "topics"));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setWrong(""); setF(x => ({ ...x, [k]: e.target.value })); };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview || busy || !client.enquire) return;
    const number = f.phone.replace(/[০-৯]/g, d => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "").replace(/^(880|88)(?=1|0)/, "").replace(/^1/, "01");
    if (!/^01[3-9]\d{8}$/.test(number)) { setWrong(tr("Check the mobile number: 11 digits, starting with 01", "মোবাইল নম্বর দেখুন: ১১ সংখ্যা, ০১ দিয়ে শুরু")); return; }
    setBusy(true);
    try {
      await client.enquire({ id, name: f.name.trim(), phone: number, topic: f.topic, about: asking, date: f.date || null, message: f.message.trim(), site: f.site });
      setDone(true); setAsking(""); setId(newId()); setF({ name: "", phone: "", topic: "", date: "", message: "", site: "" });
    } catch (x) { fail(x); } finally { setBusy(false); }
  };
  const label = "mb-1.5 block text-[0.86em] font-semibold";
  return (
    <Band tone="dark">
      <div className="grid items-start gap-9 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="sf-in">
          <h2 className={`text-[clamp(1.7em,3.8vw,2.7em)] font-bold tracking-[-0.02em] ${bn ? "leading-[1.3]" : "leading-[1.1]"}`}>{bi(s, "title")}</h2>
          {bi(s, "text") && <p className="mt-3 max-w-md leading-relaxed text-white/85">{bi(s, "text")}</p>}
          <div className="mt-7 flex flex-col items-start gap-3 text-[1.02em] font-semibold">
            {phone && <a href={telLink(phone)} className="inline-flex items-center gap-3 underline-offset-4 hover:underline"><Icon name="phone" size={19} />{phone}</a>}
            {whatsapp && <a href={waLink(whatsapp)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-3 underline-offset-4 hover:underline"><Icon name="chat" size={19} />WhatsApp</a>}
          </div>
        </div>
        {(client.enquire || preview) && (done ? (
          <div role="status" className={`${round} bg-white p-8 text-center text-black`}><span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[var(--sf-primary)] text-white"><Icon name="check" size={26} stroke={2.2} /></span><p className="mt-4 text-[1.15em] font-bold">{tr("We have your message", "আপনার বার্তা পেয়েছি")}</p><p className="mt-1 text-neutral-600">{tr("We'll call the number you gave.", "যে নম্বর দিয়েছেন সেখানে ফোন করব।")}</p><button onClick={() => setDone(false)} className="mt-5 text-[0.9em] font-semibold underline underline-offset-4">{tr("Send another", "আরেকটি পাঠান")}</button></div>
        ) : (
          <form onSubmit={e => void send(e)} className={`${round} grid gap-4 bg-white p-5 text-black sm:grid-cols-2 sm:p-7`}>
            {asking && <div className="flex items-center gap-2 rounded-[var(--sf-radius)] bg-[color-mix(in_srgb,var(--sf-primary)_8%,white)] px-3.5 py-2.5 text-[0.92em] sm:col-span-2"><span className="min-w-0 flex-1"><span className="text-neutral-600">{tr("About:", "বিষয়:")}</span> <b className="font-semibold">{asking}</b></span><button type="button" aria-label={tr("Remove", "সরান")} onClick={() => setAsking("")}><Icon name="x" size={16} /></button></div>}
            <label><span className={label}>{tr("Your name", "আপনার নাম")}</span><input required maxLength={80} autoComplete="name" value={f.name} onChange={set("name")} className={field} /></label>
            <label><span className={label}>{tr("Mobile number", "মোবাইল নম্বর")}</span><input required inputMode="tel" autoComplete="tel" maxLength={20} placeholder="01XXXXXXXXX" value={f.phone} onChange={set("phone")} aria-invalid={!!wrong} aria-describedby={wrong ? "ask-wrong" : undefined} className={field} />{wrong && <span id="ask-wrong" role="alert" className="mt-1 block text-[0.82em] font-medium text-red-700">{wrong}</span>}</label>
            {topics.length > 0 && <label className={s.date === true ? "" : "sm:col-span-2"}><span className={label}>{tr("What is it about?", "কী বিষয়ে?")}</span><select value={f.topic} onChange={set("topic")} className={field}><option value="">{tr("Choose", "বাছুন")}</option>{topics.map(x => <option key={x}>{x}</option>)}</select></label>}
            {s.date === true && <label className={topics.length ? "" : "sm:col-span-2"}><span className={label}>{bi(s, "dateLabel") || tr("Preferred date", "পছন্দের তারিখ")}</span><input type="date" value={f.date} onChange={set("date")} className={field} /></label>}
            <label className="sm:col-span-2"><span className={label}>{tr("Message (optional)", "বার্তা (ঐচ্ছিক)")}</span><textarea rows={3} maxLength={1000} value={f.message} onChange={set("message")} className={field} /></label>
            {/* People never see this one; programs that fill in every field give themselves away. */}
            <input tabIndex={-1} aria-hidden autoComplete="off" name="website" value={f.site} onChange={set("site")} className="absolute -left-[9999px] h-px w-px" />
            <button disabled={busy} className="sf-btn rounded-[var(--sf-radius)] bg-[var(--sf-primary)] px-6 py-3.5 font-semibold text-white disabled:opacity-60 sm:col-span-2">{busy ? tr("Sending…", "পাঠানো হচ্ছে…") : bi(s, "button") || tr("Send", "পাঠান")}</button>
          </form>
        ))}
      </div>
    </Band>
  );
}

export function Visit({ s }: { s: S }) {
  const { info: { settings } } = useStore(), { tr } = useLocale(), bi = useBi();
  const address = bi(s, "address"), map = str(s, "map") || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(str(s, "address") || address)}` : "");
  return (
    <Band title={bi(s, "title")}>
      <div className={`sf-in grid gap-px overflow-clip ${round} border border-current/10 bg-current/10 *:bg-[var(--sf-bg)] *:p-6 sm:*:p-8 ${address && bi(s, "hours") ? "md:grid-cols-2" : ""}`}>
        {(address || map) && <div><Icon name="mapPin" size={24} className="text-[var(--sf-accent-ink)]" /><p className="mt-3 whitespace-pre-line text-[1.08em] font-medium leading-relaxed">{address}</p>{map && <a href={map} target="_blank" rel="noreferrer" className="mt-4 inline-block font-semibold underline decoration-[var(--sf-accent)] decoration-2 underline-offset-[5px]">{tr("Open in Google Maps", "গুগল ম্যাপে দেখুন")}</a>}</div>}
        {(bi(s, "hours") || settings.phone) && <div><Icon name="clock" size={24} className="text-[var(--sf-accent-ink)]" />{bi(s, "hours") && <p className="mt-3 whitespace-pre-line text-[1.08em] font-medium leading-relaxed">{bi(s, "hours")}</p>}{settings.phone && <a href={telLink(settings.phone)} className="mt-4 inline-block font-semibold underline decoration-[var(--sf-accent)] decoration-2 underline-offset-[5px]">{settings.phone}</a>}</div>}
      </div>
    </Band>
  );
}

export function Marquee({ s }: { s: S }) {
  const bi = useBi(), words = items(s).map(i => bi(i, "name")).filter(Boolean);
  const half = Array.from({ length: Math.ceil(10 / Math.max(1, words.length)) }, () => words).flat();
  const run = (hidden?: boolean) => <ul aria-hidden={hidden} className="flex shrink-0">{half.map((w, k) => <li key={k} aria-hidden={k >= words.length || undefined} className="sf-head flex items-center whitespace-nowrap text-[1.35em] font-semibold"><span className="px-6">{w}</span><span aria-hidden className="h-2 w-2 rotate-45 bg-[var(--sf-accent)]" /></li>)}</ul>;
  return <section className="sf-marquee-box overflow-clip border-y border-current/10 py-5"><div className="sf-marquee" style={{ ["--sf-marquee" as string]: `${half.length * 4}s` }}>{run()}{run(true)}</div></section>;
}
