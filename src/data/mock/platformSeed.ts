// Demo seed for the Super Admin (phase B): team, billing, coupons, tickets, applications,
// flags, announcements, audit history and platform settings. Dates are relative to "now"
// so SLA timers and due dates look alive whenever the demo is opened.
import { demoAsset } from "./catalog";
import type { Application, AuditEntry, Coupon, FeatureFlag, Announcement, PlatformData, PlatformInvoice, PlatformPayment, PlanVersion, Tenant, Ticket } from "../types";

const DAY = 86400000;
const iso = (ms: number) => new Date(ms).toISOString();

export function buildPlatformSeed(tenants: Tenant[], versions: PlanVersion[]): PlatformData {
  const now = Date.now();
  const ago = (d: number, h = 0) => iso(now - d * DAY - h * 3600000);
  const ahead = (d: number, h = 0) => iso(now + d * DAY + h * 3600000);

  // ── invoices + payments: 3 months for every paying shop ──────────────────────
  const invoices: PlatformInvoice[] = [];
  const payments: PlatformPayment[] = [];
  let n = 1040;
  const methods: PlatformPayment["method"][] = ["bkash", "sslcommerz", "nagad", "bank"];
  tenants.forEach((t, ti) => {
    const pv = versions.find(v => v.id === t.planVersionId);
    if (!pv || pv.priceMonth === 0 || ["pending_review", "rejected", "trialing"].includes(t.status)) return;
    for (let m = 2; m >= 0; m--) {
      const start = now - (m + 1) * 30 * DAY + ti * 3600000;
      const sub = pv.priceMonth;
      const vat = Math.round(sub * 0.05);
      const unpaid = m === 0 && ["past_due", "restricted", "suspended"].includes(t.status);
      const id = `inv_${++n}`;
      invoices.push({
        id, number: `DE-2026-${n}`, tenantId: t.id, periodStart: iso(start), periodEnd: iso(start + 30 * DAY),
        lines: [{ label: `${pv.planId.replace("plan_", "").replace(/^\w/, c => c.toUpperCase())} plan · monthly`, amount: sub }],
        subtotal: sub, discount: 0, vat, total: sub + vat,
        status: unpaid ? "open" : "paid", dueAt: iso(start + 7 * DAY), paidAt: unpaid ? null : iso(start + 2 * DAY),
      });
      if (!unpaid) payments.push({ id: `pay_${n}`, tenantId: t.id, invoiceId: id, method: methods[(ti + m) % 4], ref: `TX${(n * 7919).toString(36).toUpperCase()}`, amount: sub + vat, status: "succeeded", at: iso(start + 2 * DAY) });
      else payments.push({ id: `pay_${n}f`, tenantId: t.id, invoiceId: id, method: "bkash", ref: `TX${(n * 104729).toString(36).toUpperCase()}`, amount: sub + vat, status: "failed", at: iso(start + 8 * DAY), note: "Insufficient balance" });
    }
  });

  const coupons: Coupon[] = [
    { id: "cp_1", code: "BOISHAKH26", kind: "percent", value: 20, planIds: ["plan_starter", "plan_growth"], cycles: 3, maxRedemptions: 500, redeemed: 184, startsAt: ago(60), endsAt: ahead(20), active: true },
    { id: "cp_2", code: "WELCOME500", kind: "fixed", value: 50000, planIds: [], cycles: 1, maxRedemptions: 1000, redeemed: 612, startsAt: ago(200), endsAt: null, active: true },
    { id: "cp_3", code: "PHARMA30", kind: "percent", value: 30, planIds: ["plan_growth", "plan_business"], cycles: 6, maxRedemptions: 100, redeemed: 100, startsAt: ago(120), endsAt: ago(10), active: false },
    { id: "cp_4", code: "EIDSALE", kind: "percent", value: 15, planIds: [], cycles: 1, maxRedemptions: 300, redeemed: 42, startsAt: ahead(5), endsAt: ahead(35), active: true },
  ];

  const tid = (slug: string) => `t_${slug === "selim-electronics" ? "selim" : slug === "rang-fashion" ? "rang" : slug === "shifa-pharmacy" ? "shifa" : slug}`;
  const ticket = (id: string, slug: string, subject: string, category: Ticket["category"], priority: Ticket["priority"], status: Ticket["status"], createdH: number, slaH: number, assigneeId: string | null, msgs: [Ticket["messages"][number]["from"], string, string, number][]): Ticket => ({
    id, tenantId: tid(slug), subject, category, priority, status, assigneeId,
    createdAt: iso(now - createdH * 3600000), slaDueAt: iso(now - createdH * 3600000 + slaH * 3600000),
    messages: msgs.map(([from, author, body, h], i) => ({ id: `${id}_m${i}`, from, author, body, at: iso(now - h * 3600000) })),
  });
  const tickets: Ticket[] = [
    ticket("SUP-1192", "city-gadgets", "bKash payment deducted but plan still overdue", "billing", "urgent", "open", 5, 4, "pm_farah", [["shop", "City Gadgets", "We paid ৳524 by bKash this morning (TrxID 9KX7AB12) but the dashboard still says overdue.", 5]]),
    ticket("SUP-1191", "selim-electronics", "Need help importing 900 products from Excel", "onboarding", "normal", "pending", 26, 24, "pm_rakib", [["shop", "Selim Hossain", "Can you help us import our product list? The Excel file has Bangla names.", 26], ["staff", "Rakib (Support)", "Sure! Please share the file here, we'll map the columns for you.", 24]]),
    ticket("SUP-1190", "rang-fashion", "How do I add size and colour variants?", "feature", "low", "open", 30, 48, null, [["shop", "Nusrat Jahan", "I want one product with S/M/L and 3 colours. Is that possible on Starter?", 30]]),
    ticket("SUP-1189", "nova-homeware", "Verification pending for 3 days", "verification", "high", "open", 50, 24, "pm_nadia", [["shop", "Nova Homeware", "We uploaded our trade licence on Monday. When will the shop be approved?", 50]]),
    ticket("SUP-1188", "shifa-pharmacy", "Courier API keys for Steadfast", "technical", "normal", "solved", 96, 24, "pm_rakib", [["shop", "Dr. Farhana Akter", "Where do I paste the Steadfast API key?", 96], ["staff", "Rakib (Support)", "Settings → Delivery → Steadfast. Paste the key and secret, then press Test.", 94], ["shop", "Dr. Farhana Akter", "Done, it works. Thanks!", 90]]),
    ticket("SUP-1187", "tara-boutique", "Shop became read-only", "billing", "high", "open", 3, 8, null, [["shop", "Tara Boutique", "We can't sell anymore, it says read-only. Please help, Eid sale is running.", 3]]),
  ];

  const docs = (all: boolean): Application["docs"] => [
    { kind: "trade_licence", label: "Trade licence", provided: true },
    { kind: "nid_front", label: "Owner NID (front)", provided: true },
    { kind: "nid_back", label: "Owner NID (back)", provided: all },
    { kind: "bin", label: "BIN / VAT certificate", provided: all },
    { kind: "shop_photo", label: "Shop front photo", provided: true },
  ];
  const applications: Application[] = [
    { id: "app_301", businessName: "Nova Homeware", slug: "nova-homeware", ownerName: "Nadim Rahman", phone: "+8801700000010", email: "nadim@novahome.bd", vertical: "general", district: "Dhaka", address: "House 14, Road 7, Dhanmondi", submittedAt: ago(3, 2), status: "pending", docs: docs(true), checklist: { name: true, licence: true, nid: false, address: false }, requestedPlanId: "plan_growth", tenantId: "t_nova-homeware" },
    { id: "app_302", businessName: "Rangpur Medicine Corner", slug: "rangpur-medicine", ownerName: "Abdul Kader", phone: "+8801700000022", email: "kader.rmc@gmail.com", vertical: "pharmacy", district: "Rangpur", address: "Station Road, Rangpur", submittedAt: ago(1, 5), status: "pending", docs: docs(false), checklist: { name: true, licence: false, nid: false, address: false }, requestedPlanId: "plan_starter", tenantId: "t_rangpur-medicine" },
    { id: "app_303", businessName: "Khulna Mobile House", slug: "khulna-mobile", ownerName: "Sabbir Ahmed", phone: "+8801819443322", email: "sabbir@kmh.com.bd", vertical: "electronics", district: "Khulna", address: "KDA Avenue, Khulna", submittedAt: ago(0, 6), status: "pending", docs: docs(true), checklist: { name: false, licence: false, nid: false, address: false }, requestedPlanId: "plan_growth" },
    { id: "app_299", businessName: "Feni Cloth Store", slug: "feni-cloth", ownerName: "Rokeya Begum", phone: "+8801911887766", email: "rokeya.feni@gmail.com", vertical: "fashion", district: "Feni", address: "Trunk Road, Feni", submittedAt: ago(6), status: "docs_requested", docs: docs(false), checklist: { name: true, licence: true, nid: false, address: true }, requestedPlanId: "plan_starter", message: "Please upload the back side of your NID and your BIN certificate." },
    { id: "app_297", businessName: "Rang Fashion", slug: "rang-fashion", ownerName: "Nusrat Jahan", phone: "+8801811000002", email: "nusrat@rang.com.bd", vertical: "fashion", district: "Dhaka", address: "Bashundhara City, Level 4", submittedAt: ago(8), status: "approved", docs: docs(true), checklist: { name: true, licence: true, nid: true, address: true }, requestedPlanId: "plan_starter", decidedAt: ago(6), decidedBy: "Nadia (Reviewer)", tenantId: "t_rang" },
    { id: "app_295", businessName: "Quick Cash Lenders", slug: "quick-cash", ownerName: "Unknown", phone: "+8801500000000", email: "x@temp-mail.org", vertical: "general", district: "Dhaka", address: "—", submittedAt: ago(12), status: "rejected", docs: docs(false), checklist: { name: false, licence: false, nid: false, address: false }, requestedPlanId: "plan_lite", message: "Business type not allowed (money lending). Documents did not match.", decidedAt: ago(11), decidedBy: "Nadia (Reviewer)" },
  ];

  const flags: FeatureFlag[] = [
    { key: "flag.new_pos", label: "New POS checkout", description: "Photo grid POS with sticky cart (phase C rebuild).", mode: "all", percent: 100, tenantIds: [], updatedAt: ago(1) },
    { key: "flag.ai_insights", label: "AI sales insights", description: "Daily summary of what sold and what to reorder.", mode: "tenants", percent: 0, tenantIds: ["t_selim", "t_shifa"], updatedAt: ago(4) },
    { key: "flag.whatsapp_receipts", label: "WhatsApp receipts", description: "Send receipts on WhatsApp instead of SMS.", mode: "percent", percent: 25, tenantIds: [], updatedAt: ago(9) },
    { key: "flag.bangla_calendar", label: "Bangla calendar dates", description: "Show বঙ্গাব্দ dates on receipts and reports.", mode: "off", percent: 0, tenantIds: [], updatedAt: ago(20) },
  ];

  const empty = { plans: [], verticals: [], statuses: [], districts: [], tenantIds: [] };
  const announcements: Announcement[] = [
    { id: "an_1", kind: "banner", tone: "info", titleEn: "New: courier booking with Pathao and Steadfast", titleBn: "নতুন: পাঠাও ও স্টেডফাস্ট দিয়ে কুরিয়ার বুকিং", bodyEn: "Book deliveries straight from an order.", bodyBn: "অর্ডার থেকেই সরাসরি ডেলিভারি বুক করুন।", target: { ...empty, plans: ["plan_growth", "plan_business"] }, startsAt: ago(2), endsAt: ahead(12), createdAt: ago(2), createdBy: "Hamim (Owner)", ctaLabel: "Learn more" },
    { id: "an_2", kind: "inbox", tone: "warning", titleEn: "Scheduled maintenance on Friday 2–3 AM", titleBn: "শুক্রবার রাত ২–৩টা রক্ষণাবেক্ষণ", bodyEn: "The POS keeps working offline during maintenance.", bodyBn: "রক্ষণাবেক্ষণের সময় POS অফলাইনে চলবে।", target: empty, startsAt: ahead(1), endsAt: ahead(3), createdAt: ago(0, 3), createdBy: "Hamim (Owner)" },
  ];

  const a = (d: number, actor: string, category: AuditEntry["category"], action: string, target: string, tenantId: string | null, extra: Partial<AuditEntry> = {}): AuditEntry =>
    ({ id: `aud_${Math.round((now - d * DAY) / 1000)}_${target.length}`, at: ago(d), actor, actorKind: "platform", category, action, target, tenantId, ...extra });
  const audit: AuditEntry[] = [
    a(0.1, "System", "billing", "Payment failed: bKash auto-charge", "DE-2026 invoice", "t_city-gadgets", { actorKind: "system" }),
    a(0.4, "Rakib (Support)", "support", "Replied to ticket SUP-1191", "SUP-1191", "t_selim"),
    a(1, "Hamim (Owner)", "flag", "Rolled out New POS checkout to all shops", "flag.new_pos", null, { before: { mode: "percent", percent: 50 }, after: { mode: "all", percent: 100 } }),
    a(2, "Hamim (Owner)", "announcement", "Published banner: courier booking", "an_1", null),
    a(3, "System", "lifecycle", "Moved to restricted (grace period over)", "Tara Boutique", "t_tara-boutique", { actorKind: "system", before: { status: "past_due" }, after: { status: "restricted" } }),
    a(5, "Hamim (Owner)", "override", "Granted reports.vat_mushak until 31 Dec", "Rang Fashion", "t_rang", { reason: "Trial extension for VAT demo requested by owner", after: { key: "reports.vat_mushak", value: true } }),
    a(6, "Nadia (Reviewer)", "application", "Approved application · Starter, 14-day trial", "Rang Fashion", "t_rang"),
    a(9, "Hamim (Owner)", "lifecycle", "Suspended shop", "Barishal Fresh", "t_barishal-fresh", { before: { status: "restricted" }, after: { status: "suspended" }, reason: "Unpaid for 45 days after restriction" }),
    a(14, "Sadia (Finance)", "coupon", "Created coupon BOISHAKH26", "BOISHAKH26", null),
    a(30, "Hamim (Owner)", "plan", "Published Growth v1", "Growth", null),
  ];

  return {
    members: [
      { id: "pm_hamim", name: "Hamim", email: "hamim@devengine.app", role: "owner", totp: true, status: "active", lastLoginAt: ago(0, 1), avatar: demoAsset("people/p52.jpg") },
      { id: "pm_sadia", name: "Sadia", email: "sadia@devengine.app", role: "finance", totp: true, status: "active", lastLoginAt: ago(1), avatar: demoAsset("people/p33.jpg") },
      { id: "pm_rakib", name: "Rakib", email: "rakib@devengine.app", role: "support", totp: true, status: "active", lastLoginAt: ago(0, 4), avatar: demoAsset("people/p15.jpg") },
      { id: "pm_farah", name: "Farah", email: "farah@devengine.app", role: "support", totp: false, status: "active", lastLoginAt: ago(2), avatar: demoAsset("people/p47.jpg") },
      { id: "pm_nadia", name: "Nadia", email: "nadia@devengine.app", role: "reviewer", totp: true, status: "active", lastLoginAt: ago(0, 8), avatar: demoAsset("people/p5.jpg") },
      { id: "pm_tanim", name: "Tanim", email: "tanim@devengine.app", role: "viewer", totp: false, status: "invited", lastLoginAt: null },
    ],
    invoices: invoices.sort((x, y) => y.periodStart.localeCompare(x.periodStart)),
    payments: payments.sort((x, y) => y.at.localeCompare(x.at)),
    coupons,
    tickets,
    cannedReplies: [
      { id: "cr_1", title: "Payment received", body: "Thanks! We've confirmed your payment and your plan is active again." },
      { id: "cr_2", title: "Need more documents", body: "To finish verification please upload the back of your NID and your BIN certificate." },
      { id: "cr_3", title: "Import help", body: "Please share your Excel/CSV here. We'll map the columns and import it for you within 24 hours." },
    ],
    audit: audit.map((e, i) => ({ ...e, id: `aud_seed_${i}` })),
    flags,
    announcements,
    applications,
    sessions: [],
    events: [
      { id: "ev_1", tenantId: "t_tara-boutique", from: "past_due", to: "restricted", reason: "Grace period over", actor: "System", at: ago(3) },
      { id: "ev_2", tenantId: "t_tara-boutique", from: "active", to: "past_due", reason: "Renewal payment failed", actor: "System", at: ago(10) },
      { id: "ev_3", tenantId: "t_barishal-fresh", from: "restricted", to: "suspended", reason: "Unpaid for 45 days after restriction", actor: "Hamim (Owner)", at: ago(9) },
      { id: "ev_4", tenantId: "t_rang", from: "pending_review", to: "trialing", reason: "Application approved", actor: "Nadia (Reviewer)", at: ago(6) },
      { id: "ev_5", tenantId: "t_selim", from: "trialing", to: "active", reason: "First payment received", actor: "System", at: ago(270) },
    ],
    notes: [
      { id: "nt_1", tenantId: "t_selim", author: "Hamim (Owner)", body: "Reference customer: happy to talk to new electronics shops. Wants WhatsApp receipts early.", at: ago(12), pinned: true },
      { id: "nt_2", tenantId: "t_selim", author: "Rakib (Support)", body: "Opening a third branch in Sylhet in January; will need the extra branch add-on.", at: ago(3) },
    ],
    catalogue: {},
    settings: {
      general: { name: "DevEngine POS", supportWhatsapp: "+8801700000000", supportEmail: "support@devengine.app", defaultLang: "bn" },
      lifecycle: { graceDays: 7, restrictionDays: 14, retentionDays: 90, trialDays: 14 },
      tax: { vatPct: 5, bin: "004512345-0101", invoicePrefix: "DE-2026-" },
      gateways: [
        { id: "sslcommerz", name: "SSLCommerz", enabled: true, mode: "sandbox", key: "devengine_test_••••••7f2a" },
        { id: "bkash", name: "bKash Payment Gateway", enabled: true, mode: "sandbox", key: "bk_app_••••••91c0" },
        { id: "nagad", name: "Nagad", enabled: false, mode: "sandbox", key: "" },
      ],
      sms: { providers: [{ id: "ssl_wireless", name: "SSL Wireless", enabled: true }, { id: "bulksmsbd", name: "BulkSMSBD", enabled: true }, { id: "alpha", name: "Alpha SMS", enabled: false }], sender: "DevEngine", resalePrice: 40 },
      couriers: [{ id: "steadfast", name: "Steadfast", enabled: true }, { id: "pathao", name: "Pathao", enabled: true }, { id: "redx", name: "RedX", enabled: true }, { id: "ecourier", name: "eCourier", enabled: false }, { id: "paperfly", name: "Paperfly", enabled: false }],
      templates: [
        { id: "tpl_renew", name: "Renewal reminder", channel: "sms", en: "{shop}: your DevEngine plan renews on {date}. Pay ৳{amount}: {link}", bn: "{shop}: আপনার DevEngine প্ল্যান {date} তারিখে নবায়ন হবে। ৳{amount} পরিশোধ করুন: {link}" },
        { id: "tpl_pastdue", name: "Payment overdue", channel: "sms", en: "{shop}: payment of ৳{amount} is overdue. Pay now to avoid read-only mode: {link}", bn: "{shop}: ৳{amount} বকেয়া। রিড-অনলি এড়াতে এখনই পরিশোধ করুন: {link}" },
        { id: "tpl_approved", name: "Shop approved", channel: "email", en: "Welcome to DevEngine, {owner}! {shop} is approved. Your trial ends on {date}.", bn: "DevEngine-এ স্বাগতম, {owner}! {shop} অনুমোদিত হয়েছে। আপনার ট্রায়াল শেষ হবে {date}।" },
      ],
      security: { require2fa: true, sessionHours: 12, ipAllowlist: "" },
      reservedSlugs: ["admin", "workspace", "api", "app", "www", "help", "support", "billing", "signin", "signup", "login", "devengine", "shop", "store"],
      dunning: { reminderDays: [7, 3, 1], retryDays: [1, 3, 5], autoCharge: false },
    },
    currentMemberId: "pm_hamim",
    upgradeRules: {
      plan_lite: ["plan_starter", "plan_growth", "plan_business"],
      plan_starter: ["plan_lite", "plan_growth", "plan_business"],
      plan_growth: ["plan_starter", "plan_business", "plan_enterprise"],
      plan_business: ["plan_growth", "plan_enterprise"],
      plan_enterprise: ["plan_business"],
    },
  };
}
