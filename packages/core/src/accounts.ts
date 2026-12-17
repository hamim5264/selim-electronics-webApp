// Cash, bank and wallet accounts, shared by the web app and the backend. Pure: no I/O.
//
// Where a balance comes from: opening balance + what the shop's own ledgers say (sales, refunds, khata, suppliers,
// expenses, payroll, courier payouts, gift cards), read live from the start day + the account's own entries (transfers,
// other income, the owner's money, loans, corrections). Nothing is copied, so nothing can drift or count twice.
//
// The rule for cash: one cash account is ALL the cash of its branch, in the drawers and in the safe together.
//  - Cash taken at the till, refunds in cash and cash paid from a drawer change it once, through the sale, the refund or
//    the expense itself. It makes no difference whether a drawer was used.
//  - A counted float, and cash moved into or out of a drawer, only moves money between drawer and safe: it changes nothing.
//    Cash that went to the bank or to the owner is written down here once, as a transfer or a drawing; the drawer's own
//    "bank deposit" or "owner took it" can be picked for that, and only once.
//  - When a drawer is closed and the count differs from what it should hold, that difference is real, so it counts then.
//    That is why cash is only corrected while no drawer is open: otherwise the same gap would count twice.

export const ACCOUNT_KINDS = ["cash", "bank", "wallet", "other"] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];
export const ACCOUNT_KIND_LABEL: Record<AccountKind, [string, string]> = { cash: ["Cash", "ক্যাশ"], bank: ["Bank", "ব্যাংক"], wallet: ["Mobile wallet", "মোবাইল ওয়ালেট"], other: ["Other", "অন্যান্য"] };

/** Every way money can come in or go out somewhere in the app. */
export const MONEY_METHODS = ["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr", "bank", "cheque"] as const;
export type MoneyMethod = (typeof MONEY_METHODS)[number];
export const METHOD_LABEL: Record<MoneyMethod, [string, string]> = {
  cash: ["Cash", "নগদ"], bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ (মোবাইল)"], rocket: ["Rocket", "রকেট"], upay: ["Upay", "উপায়"], card: ["Card", "কার্ড"], bangla_qr: ["Bangla QR", "বাংলা কিউআর"], bank: ["Bank transfer", "ব্যাংক ট্রান্সফার"], cheque: ["Cheque", "চেক"],
};
/** What a new account of this kind usually takes. */
export const USUAL_METHODS: Record<AccountKind, MoneyMethod[]> = { cash: ["cash"], bank: ["bank", "cheque", "card", "bangla_qr"], wallet: ["bkash"], other: [] };

export const ENTRY_KINDS = ["transfer", "fee", "income", "capital", "drawing", "loan", "loan_back", "correction"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
/** Where a line of a statement came from: the shop's own ledgers, or an entry of the account. */
export const FACT_SOURCES = ["sale", "void", "refund", "collection", "gift_card", "courier", "expense", "supplier", "drawer"] as const;
export type FactSource = (typeof FACT_SOURCES)[number];
export type MoneySource = FactSource | EntryKind;
export const SOURCE_LABEL: Record<MoneySource, [string, string]> = {
  sale: ["Sale", "বিক্রি"], void: ["Cancelled sale", "বাতিল বিক্রি"], refund: ["Refund", "ফেরত"], collection: ["Khata collection", "বাকি আদায়"], gift_card: ["Gift card sold", "গিফট কার্ড বিক্রি"], courier: ["Courier payout", "কুরিয়ারের টাকা"],
  expense: ["Expense", "খরচ"], supplier: ["Supplier payment", "সরবরাহকারীকে পরিশোধ"], drawer: ["Drawer difference at closing", "ড্রয়ার গণনার পার্থক্য"],
  transfer: ["Transfer", "ট্রান্সফার"], fee: ["Charge", "চার্জ"], income: ["Other income", "অন্য আয়"], capital: ["Owner put money in", "মালিকের বিনিয়োগ"], drawing: ["Owner took money", "মালিকের উত্তোলন"],
  loan: ["Loan", "ঋণ"], loan_back: ["Loan paid back", "ঋণ পরিশোধ"], correction: ["Correction", "সংশোধন"],
};

export const INCOME_CATEGORIES: Record<string, [string, string]> = {
  rent: ["Rent received", "ভাড়া পাওয়া"], commission: ["Commission", "কমিশন"], service: ["Service charge", "সার্ভিস চার্জ"], interest: ["Bank interest", "ব্যাংকের মুনাফা"], scrap: ["Cartons and scrap sold", "কার্টন ও ভাঙারি বিক্রি"], sponsor: ["Company incentive", "কোম্পানির ইনসেনটিভ"], other: ["Other", "অন্যান্য"],
};
export const incomeLabel = (c: string, bn = false): string => INCOME_CATEGORIES[c]?.[bn ? 1 : 0] ?? c;

/** What the entry adds to the account. A loan taken comes in and is paid back out; a loan given is the other way round. */
export function signOf(kind: "income" | "capital" | "drawing" | "loan" | "loan_back", direction: "taken" | "given" = "taken"): 1 | -1 {
  if (kind === "income" || kind === "capital") return 1;
  if (kind === "drawing") return -1;
  return (kind === "loan") === (direction === "taken") ? 1 : -1;
}
/** What is left of a loan, from the signed amounts of its entries in the accounts. */
export const loanLeft = (direction: string, signedSum: number): number => (direction === "taken" ? signedSum : -signedSum);

// ── balance overview (management view, not audited accounts) ─────────────────────────
export type BalanceFacts = {
  accounts: number; stock: number; dues: number; supplierAdvance: number; loansGiven: number;
  suppliers: number; loansTaken: number; customerAdvance: number; cards: number;
};
export type BalanceLine = { key: keyof BalanceFacts; amount: number };
export type BalanceOverview = { have: BalanceLine[]; owe: BalanceLine[]; haveTotal: number; oweTotal: number; net: number };
/** What the shop has, what it owes, and the difference. */
export function balanceOverview(f: BalanceFacts): BalanceOverview {
  const line = (key: keyof BalanceFacts): BalanceLine => ({ key, amount: f[key] });
  const have = (["accounts", "stock", "dues", "supplierAdvance", "loansGiven"] as const).map(line), owe = (["suppliers", "loansTaken", "customerAdvance", "cards"] as const).map(line);
  const sum = (ls: BalanceLine[]) => ls.reduce((s, l) => s + l.amount, 0);
  const haveTotal = sum(have), oweTotal = sum(owe);
  return { have, owe, haveTotal, oweTotal, net: haveTotal - oweTotal };
}
