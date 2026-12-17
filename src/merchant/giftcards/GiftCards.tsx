// Gift cards and store credit (docs/phase-D §5.3): issue, look up a balance, history, cancel. Selling a card
// is not revenue: its balance is a liability until spent at the till. Route: gift-cards · gift-cards/:code
import { useState } from "react";
import { mockNow } from "../../data/mock/store";
import { GIFT_CARD_MIN } from "@devengine/core/rewards";
import { shopConnected } from "../../data/shop/connected";
import { cardProblem, drawerSession, findCard, giftCardLiability } from "../../data/shop/money";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { GiftCard, PayMethod } from "../../data/shop/types";
import { useGiftCard, useGiftCards, type Loading } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Sheet, { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { ReasonDialog } from "../../workspace/kit";
import { useCan } from "../access";
import { FilterSelect, KV, Page, SearchBox, printNode, useMerchantNav } from "../kit";
import { AmountField, MethodChips, WhenLoaded, useNames } from "../money/shared";

export default function GiftCards({ sub }: { sub: string[] }) {
  const { tr, bn, money, num, date } = useLocale();
  const writable = useCan()("promotions.create", { write: true });
  const { go } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [issuing, setIssuing] = useState(false);
  const list = useGiftCards(q, kind);
  const one = useGiftCard(sub[0] ?? null);
  const figures = db.figures?.cards;
  const open = sub[0] ? findCard(db, sub[0]) : undefined;
  const s = toAsciiDigits(q).trim().toUpperCase().replace(/-/g, "");
  const cust = (id?: string | null) => { const c = db.customers.find(x => x.id === id); return c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : null; };
  // on the server: the cards that match, with what changed here since
  const rows = shopConnected ? list.cards.map(g => db.giftCards.find(x => x.id === g.id) ?? g) : db.giftCards
    .filter(g => kind === "all" || g.kind === kind)
    .filter(g => !s || g.code.replace(/-/g, "").includes(s) || (cust(g.customerId) ?? "").toUpperCase().includes(s))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const state = (g: GiftCard) => (g.status === "void" ? "void" : g.expiresAt && new Date(g.expiresAt) <= now ? "expired" : g.balance <= 0 ? "used" : "active");
  const STATE: Record<string, [string, string, "success" | "neutral" | "warning" | "danger"]> = { active: ["Active", "সক্রিয়", "success"], used: ["Used up", "শেষ", "neutral"], expired: ["Expired", "মেয়াদোত্তীর্ণ", "warning"], void: ["Cancelled", "বাতিল", "danger"] };
  const active = figures?.active ?? db.giftCards.filter(g => state(g) === "active").length;
  const sold = figures?.sold ?? db.giftCardTxns.filter(t => t.kind === "issue").reduce((x, t) => x + t.amount, 0);
  const redeemed = figures?.spent ?? -db.giftCardTxns.filter(t => t.kind === "redeem").reduce((x, t) => x + t.amount, 0);

  const columns: Column<GiftCard>[] = [
    { key: "c", header: tr("Code", "কোড"), render: g => <span className="font-mono text-[13px] font-bold">{g.code}</span> },
    { key: "k", header: tr("Kind", "ধরন"), render: g => <span className="text-neutral-600">{g.kind === "store_credit" ? tr("Store credit", "স্টোর ক্রেডিট") : tr("Gift card", "গিফট কার্ড")}</span> },
    { key: "h", header: tr("Holder", "ধারক"), render: g => <span className="text-neutral-700">{cust(g.customerId) ?? "—"}</span> },
    { key: "i", header: tr("Issued", "ইস্যু"), hideMd: true, render: g => <span className="text-neutral-600">{date(g.createdAt)}</span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: g => { const st = state(g); return <StatusBadge tone={STATE[st][2]}>{bn ? STATE[st][1] : STATE[st][0]}</StatusBadge>; } },
    { key: "b", header: tr("Balance", "ব্যালান্স"), align: "right", render: g => <span className="font-semibold tabular-nums">{money(g.balance)}</span> },
  ];
  return (
    <Page title={tr("Gift cards", "গিফট কার্ড")} subtitle={tr("Sell gift cards and see store credit from returns", "গিফট কার্ড বিক্রি ও ফেরতের স্টোর ক্রেডিট")}
      actions={<Button icon="plus" disabled={!writable} onClick={() => setIssuing(true)}>{tr("Sell a gift card", "গিফট কার্ড বিক্রি")}</Button>}>
      {(!shopConnected || figures) && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Outstanding (liability)", "বকেয়া (দায়)")} value={money(giftCardLiability(db, now))} icon="card" sub={tr("owed to customers in goods", "গ্রাহকের পাওনা")} />
        <StatCard label={tr("Active cards", "সক্রিয় কার্ড")} value={num(active)} icon="tag" />
        <StatCard label={tr("Sold", "বিক্রি")} value={money(sold)} icon="banknote" />
        <StatCard label={tr("Spent at the till", "ক্যাশে ব্যবহৃত")} value={money(redeemed)} icon="pos" />
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Card code or customer", "কার্ড কোড বা গ্রাহক")} />
        <FilterSelect label={tr("Kind", "ধরন")} value={kind} onChange={setKind} options={[{ value: "all", label: tr("All", "সব") }, { value: "gift", label: tr("Gift cards", "গিফট কার্ড") }, { value: "store_credit", label: tr("Store credit", "স্টোর ক্রেডিট") }]} />
      </div>
      <DataView rows={list.ready ? rows : undefined} loading={!list.ready && !list.error} error={rows.length ? null : list.error || null} onRetry={list.reload} columns={columns} rowKey={g => g.id} onRowClick={g => go(`gift-cards/${g.code}`)}
        empty={<EmptyState icon="card" title={tr("No cards", "কোনো কার্ড নেই")} />}
        renderCard={g => (
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0"><span className="block font-mono text-[14px] font-bold">{g.code}</span><span className="block truncate text-[12px] text-neutral-500">{cust(g.customerId) ?? (g.kind === "store_credit" ? tr("Store credit", "স্টোর ক্রেডিট") : tr("Gift card", "গিফট কার্ড"))}</span></span>
            <span className="text-[15px] font-bold tabular-nums">{money(g.balance)}</span>
          </div>
        )} />
      {list.more && <div className="flex justify-center"><Button variant="secondary" loading={list.loading} onClick={list.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
      {issuing && <IssueSheet onClose={() => setIssuing(false)} onIssued={c => go(`gift-cards/${c.code}`)} />}
      {open ? <CardDialog card={open} history={one} onClose={() => go("gift-cards")} />
        : sub[0] && shopConnected && <Dialog open onClose={() => go("gift-cards")} title={sub[0].toUpperCase()}><WhenLoaded of={[one]}><p className="text-[13.5px] text-neutral-600">{tr("No card with this code", "এই কোডের কার্ড নেই")}</p></WhenLoaded></Dialog>}
    </Page>
  );
}

function CardPrint({ card, shop }: { card: GiftCard; shop: string }) {
  return (
    <div style={{ fontFamily: "Inter, Arial, sans-serif", width: "72mm", padding: "4mm", border: "1px solid #000", borderRadius: "4mm", color: "#000" }}>
      <div style={{ fontWeight: 700, fontSize: "13px" }}>{shop}</div>
      <div style={{ fontSize: "10px" }}>GIFT CARD</div>
      <div style={{ fontSize: "22px", fontWeight: 700, margin: "6px 0" }}>Tk {(card.initial / 100).toLocaleString("en-IN")}</div>
      <div style={{ fontFamily: "monospace", fontSize: "15px", letterSpacing: "1px" }}>{card.code}</div>
      {card.expiresAt && <div style={{ fontSize: "10px", marginTop: "4px" }}>Valid until {card.expiresAt.slice(0, 10)}</div>}
      <div style={{ fontSize: "9px", marginTop: "6px" }}>Show this code at the counter. Not exchangeable for cash.</div>
    </div>
  );
}

/** Sells a new card, or puts more money on `card`. */
function IssueSheet({ card: topUp, onClose, onIssued }: { card?: GiftCard; onClose: () => void; onIssued?: (c: GiftCard) => void }) {
  const { tr, bn, money } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const names = useNames();
  const { activeBranch } = useMerchantNav();
  const customers = useShop(d => d.customers);
  const sessions = useShop(d => d.sessions);
  const shop = useShop(d => d.settings.nameEn);
  const [amount, setAmount] = useState(100000);
  const [customerId, setCustomerId] = useState("");
  const [months, setMonths] = useState("12");
  const [method, setMethod] = useState<PayMethod>("cash");
  const [trx, setTrx] = useState("");
  const drawer = method === "cash" ? drawerSession({ sessions }, activeBranch.id) : undefined;
  const issue = () => void saving(async () => {
      const paid = { amount, method, trxId: trx, branchId: activeBranch.id, sessionId: drawer?.id ?? null };
      if (topUp) {
        const card = await actions.topUpCard(topUp.id, paid);
        toast(tr(`${money(amount)} added: ${card.code} has ${money(card.balance)}`, `${money(amount)} যোগ হয়েছে: ${card.code}-এ ${money(card.balance)} আছে`), "success");
        onClose();
        return;
      }
      const exp = months === "0" ? null : (() => { const d = mockNow(); d.setMonth(d.getMonth() + Number(months)); return d.toISOString(); })();
      const card = await actions.issueCard({ ...paid, customerId: customerId || null, expiresAt: exp });
      printNode(<CardPrint card={card} shop={shop} />, "80mm auto");
      toast(tr(`${card.code} sold for ${money(card.initial)}`, `${card.code} বিক্রি হয়েছে ${money(card.initial)}`), "success");
      onClose();
      onIssued?.(card);
  });
  return (
    <Sheet open onClose={onClose} title={topUp ? tr("Add money to the card", "কার্ডে টাকা যোগ") : tr("Sell a gift card", "গিফট কার্ড বিক্রি")}
      footer={<Button block size="lg" loading={busy} disabled={amount < GIFT_CARD_MIN || (method !== "cash" && trx.trim().length < 4)} onClick={issue}>{topUp ? tr("Take payment", "টাকা নিন") : tr("Take payment and print", "টাকা নিন ও প্রিন্ট")} {money(amount)}</Button>}>
      <div className="space-y-4">
        <AmountField autoFocus paisa={amount} onChange={setAmount} label={topUp ? tr("Amount to add", "যত যোগ হবে") : tr("Card value", "কার্ডের মূল্য")} quick={[50000, 100000, 200000, 500000]} />
        {!topUp && <><Select label={tr("For a customer (optional)", "গ্রাহকের জন্য (ঐচ্ছিক)")} value={customerId} onChange={setCustomerId} options={[{ value: "", label: tr("Anyone who has the code", "কোড থাকা যে কেউ") }, ...customers.map(c => ({ value: c.id, label: `${bn && c.nameBn ? c.nameBn : c.nameEn} · ${c.phone}` }))]} />
        <Select label={tr("Valid for", "মেয়াদ")} value={months} onChange={setMonths} options={[{ value: "6", label: tr("6 months", "৬ মাস") }, { value: "12", label: tr("1 year", "১ বছর") }, { value: "24", label: tr("2 years", "২ বছর") }, { value: "0", label: tr("No expiry", "মেয়াদ নেই") }]} /></>}
        <div className="space-y-2"><span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Paid by", "মাধ্যম")}</span><MethodChips value={method} onChange={setMethod} options={["cash", "bkash", "nagad", "card"]} /></div>
        {method !== "cash" && <TextInput label={tr("Transaction ID", "ট্রানজেকশন আইডি")} value={trx} onChange={e => setTrx(e.target.value)} />}
        {drawer && <p className="text-[12px] text-neutral-500">{tr(`Cash goes into the ${names.register(drawer.registerId)} drawer.`, `নগদ ${names.register(drawer.registerId)} ড্রয়ারে যাবে।`)}</p>}
        <p className="rounded-xl bg-neutral-50 px-3 py-2 text-[12px] text-neutral-600">{tr("Not counted as sales until the card is spent.", "কার্ড ব্যবহারের আগে বিক্রি হিসেবে গণ্য নয়।")}</p>
      </div>
    </Sheet>
  );
}

function CardDialog({ card, history, onClose }: { card: GiftCard; history: Loading; onClose: () => void }) {
  const { tr, bn, money, date } = useLocale();
  const can = useCan();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const names = useNames();
  const db = useShop(d => d);
  const [voiding, setVoiding] = useState(false);
  const [adding, setAdding] = useState(false);
  const txns = db.giftCardTxns.filter(t => t.cardId === card.id).slice().sort((a, b) => b.at.localeCompare(a.at));
  const problem = cardProblem(card, mockNow());
  const c = db.customers.find(x => x.id === card.customerId);
  const KIND: Record<string, [string, string]> = { issue: ["Sold", "বিক্রি"], redeem: ["Spent", "ব্যবহার"], refund: ["Credited", "জমা"], topup: ["Topped up", "টপ-আপ"], void: ["Cancelled", "বাতিল"], expire: ["Expired", "মেয়াদোত্তীর্ণ"] };
  const invoice = (id?: string | null) => { const no = id && db.sales.find(s => s.id === id)?.invoiceNo; return no ? ` · ${no}` : ""; };
  const live = card.status === "active" && (!card.expiresAt || new Date(card.expiresAt) > mockNow());
  return (
    <Dialog open onClose={onClose} title={card.code}
      footer={card.status === "active" ? <>
        {can("promotions.edit", { write: true }) && <Button variant="danger" loading={busy} onClick={() => setVoiding(true)}>{tr("Cancel card", "কার্ড বাতিল")}</Button>}
        {live && card.kind === "gift" && can("promotions.create", { write: true }) && <Button icon="plus" onClick={() => setAdding(true)}>{tr("Add money", "টাকা যোগ")}</Button>}
      </> : undefined}>
      <div className="space-y-3">
        <div className="rounded-2xl bg-black p-4 text-white"><div className="text-[12px] opacity-70">{card.kind === "store_credit" ? tr("Store credit", "স্টোর ক্রেডিট") : tr("Gift card", "গিফট কার্ড")}</div><div className="text-[28px] font-bold tabular-nums">{money(card.balance)}</div><div className="text-[12px] opacity-70">{problem ?? tr("Ready to use at the till", "ক্যাশে ব্যবহারযোগ্য")}</div></div>
        <div className="space-y-0.5 text-[13px]"><KV k={tr("Holder", "ধারক")} v={c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : "—"} /><KV k={tr("Issued", "ইস্যু")} v={date(card.createdAt)} /><KV k={tr("Expires", "মেয়াদ")} v={card.expiresAt ? date(card.expiresAt) : tr("Never", "নেই")} /></div>
        <WhenLoaded of={[history]}><ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
          {txns.map(t => <li key={t.id} className="flex items-center justify-between px-3 py-2 text-[13px]"><span><span className="font-semibold">{bn ? KIND[t.kind][1] : KIND[t.kind][0]}</span>{invoice(t.saleId)}<span className="block text-[12px] text-neutral-500">{date(t.at, true)} · {names.staff(t.by)}{t.note ? ` · ${t.note}` : ""}</span></span><span className={`font-semibold tabular-nums ${t.amount > 0 ? "text-cyan-700" : ""}`}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</span></li>)}
        </ul></WhenLoaded>
      </div>
      <ReasonDialog open={voiding} onClose={() => setVoiding(false)} minLength={3} danger title={tr("Cancel this card?", "এই কার্ড বাতিল করবেন?")} confirmLabel={tr("Cancel card", "কার্ড বাতিল")}
        body={tr(`The remaining ${money(card.balance)} is written off. Refund the customer separately if needed.`, `বাকি ${money(card.balance)} বাতিল হবে। প্রয়োজনে আলাদাভাবে টাকা ফেরত দিন।`)}
        onConfirm={r => void saving(async () => { await actions.voidCard(card.id, r); toast(tr("Card cancelled", "কার্ড বাতিল")); })} />
      {adding && <IssueSheet card={card} onClose={() => setAdding(false)} />}
    </Dialog>
  );
}
