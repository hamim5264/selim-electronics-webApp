import SuperAdminIcon from "../components/SuperAdminIcon";
import devEngineFaviconImg from "../../asstes/images/devengine_favicons.png";
import { AuditCategory, PlatformState, PlatformTenant, SupportTicket } from "../platform/platformState";
import { AuditView, ContentView, FeaturesView, OrganisationsView, OverviewView, PlansView, ProfileView, SettingsView, SubscriptionsView, SuperAdminViewProps, SupportView, VerificationView } from "../components/SuperAdminViews";
import { Badge, Btn, Input, Modal } from "../ui/legacy/primitives";
import { Icon, icons } from "../ui/legacy/icons";
import { LandscapeLogo } from "../marketing/brand";
import { PublicSiteManager, VerificationQueue } from "../marketing/registration";
import { SelectField, Toggle, WorkspacePageHeader } from "../ui/legacy/blocks";
import { SettingsRow } from "../merchant/settings/SettingsPage";
import { SuperAdminIconName } from "../components/SuperAdminIcon";
import { saasPlans } from "../marketing/LandingPage";
import { useEffect, useRef, useState } from "react";

export function PlatformAdminModule({ active, onNavigate, onExit }: { active: string; onNavigate: (tab: string) => void; onExit: () => void }) {
  const [selectedOrg, setSelectedOrg] = useState("Selim Electronics");
  const [plan, setPlan] = useState("Growth");
  const [suspended, setSuspended] = useState(false);
  const [notice, setNotice] = useState("");
  const [flags, setFlags] = useState({ transfers: true, loyalty: false, ai: false, api: true });
  const [tickets, setTickets] = useState([{ id: "SUP-184", title: "Payment verification delay", tenant: "Urban Mart", state: "Urgent" }, { id: "SUP-183", title: "Need another branch", tenant: "Nova Homeware", state: "Open" }, { id: "SUP-182", title: "Import assistance", tenant: "Selim Electronics", state: "Open" }]);
  const menu = [{ id: "overview", label: "Overview", icon: "dashboard" }, { id: "organisations", label: "Organisations", icon: "suppliers" }, { id: "verification", label: "Verification queue", icon: "shield" }, { id: "plans", label: "Plans & billing", icon: "wallet" }, { id: "revenue", label: "Revenue", icon: "finance" }, { id: "support", label: "Support queue", icon: "notifications" }, { id: "website", label: "Website content", icon: "info" }, { id: "flags", label: "Feature flags", icon: "sliders" }, { id: "audit", label: "Audit log", icon: "activity" }];
  if (active === "website") return <PublicSiteManager onBack={() => onNavigate("overview")} />;
  if (active === "verification") return <VerificationQueue onBack={() => onNavigate("overview")} />;
  const content = active === "organisations" ? <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]"><section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b border-slate-200 p-5"><div><h2 className="text-[16px] font-bold">All organisations</h2><p className="mt-1 text-[12px] text-slate-500">Create, review, suspend or impersonate a tenant workspace.</p></div><Btn onClick={() => setNotice("Organisation creation flow opened — UI ready for backend provisioning.")} iconLeft={<Icon d={icons.plus} size={13} />}>New organisation</Btn></div><div className="divide-y divide-slate-100">{[{ name: "Selim Electronics", plan: "Growth", owner: "MD. Selim", locations: 3, state: "Active" }, { name: "Nova Homeware", plan: "Scale", owner: "N. Rahman", locations: 11, state: "Active" }, { name: "Urban Mart", plan: "Starter", owner: "A. Hasan", locations: 1, state: "Trial" }].map(org => <button key={org.name} onClick={() => { setSelectedOrg(org.name); setPlan(org.plan); setSuspended(false); }} className={`grid w-full grid-cols-[1.2fr_0.6fr_0.7fr_0.5fr] gap-3 px-5 py-4 text-left text-[13px] transition ${selectedOrg === org.name ? "bg-slate-50" : "hover:bg-slate-50"}`}><span><span className="block font-semibold">{org.name}</span><span className="mt-1 block text-[11px] text-slate-500">Owner · {org.owner}</span></span><span className="text-slate-600">{org.plan}</span><span className="text-slate-600">{org.locations} branches</span><span><Badge variant={org.state === "Active" ? "success" : "info"}>{org.state}</Badge></span></button>)}</div></section><aside className="rounded-xl border border-slate-200 bg-white p-5"><div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Tenant control</div><h2 className="mt-2 text-[20px] font-bold">{selectedOrg}</h2><div className="mt-5 space-y-4"><SelectField label="Subscription plan" value={plan} onChange={setPlan} options={saasPlans.map(item => ({ value: item.name, label: item.name }))} /><SettingsRow label="Tenant access" sub={suspended ? "Workspace sign-in is blocked" : "Workspace is active"}><Toggle checked={!suspended} onChange={value => { setSuspended(!value); setNotice(value ? "Tenant access restored." : "Tenant has been suspended in this UI preview."); }} /></SettingsRow><SettingsRow label="Read-only maintenance" sub="Prevent data changes while reviewing issues"><Toggle checked={false} onChange={() => setNotice("Maintenance mode updated in UI preview.")} /></SettingsRow></div><div className="mt-5 grid grid-cols-2 gap-2"><Btn variant="secondary" size="sm" onClick={() => setNotice("Impersonation session prepared. Production must require a reason and audit log.")}>View as tenant</Btn><Btn variant="secondary" size="sm" onClick={() => setNotice(`Plan changed to ${plan} in UI preview.`)}>Save controls</Btn></div></aside></div> : active === "plans" ? <div className="grid gap-5 xl:grid-cols-[1fr_0.8fr]"><section className="rounded-xl border border-slate-200 bg-white p-6"><h2 className="text-[17px] font-bold">Subscription catalogue</h2><p className="mt-1 text-[12px] text-slate-500">Configure commercially available plans and their entitlements.</p><div className="mt-5 space-y-3">{saasPlans.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"><div><div className="font-semibold">{item.name}</div><div className="mt-1 text-[12px] text-slate-500">{item.locations} · {item.price}{item.price === "Custom" ? "" : "/mo"}</div></div><div className="flex gap-2"><Btn variant="secondary" size="sm" onClick={() => setNotice(`${item.name} entitlements editor opened.`)}>Edit entitlements</Btn><Btn variant="ghost" size="sm" onClick={() => setNotice(`${item.name} plan visibility updated.`)}>Published</Btn></div></div>)}</div></section><aside className="rounded-xl border border-slate-200 bg-white p-6"><h2 className="text-[17px] font-bold">Billing operations</h2><div className="mt-5 space-y-3">{[{ text: "6 payment retries", action: "Run retries" }, { text: "3 invoices overdue", action: "Send reminders" }, { text: "12 trial expirations", action: "Review trials" }].map(item => <div key={item.text} className="flex items-center justify-between rounded-lg bg-slate-50 p-3"><span className="text-[13px] font-medium">{item.text}</span><Btn size="sm" variant="secondary" onClick={() => setNotice(`${item.action} action completed in UI preview.`)}>{item.action}</Btn></div>)}</div></aside></div> : active === "support" ? <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-200 p-5"><h2 className="text-[17px] font-bold">Support queue</h2><p className="mt-1 text-[12px] text-slate-500">Track tenant requests with ownership, priority and resolution actions.</p></div>{tickets.map(ticket => <div key={ticket.id} className="flex flex-wrap items-center gap-4 border-b border-slate-100 p-5 last:border-0"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[12px] font-bold">?</div><div className="min-w-[220px] flex-1"><div className="text-[13px] font-semibold">{ticket.title}</div><div className="mt-1 text-[11px] text-slate-500">{ticket.id} · {ticket.tenant}</div></div><Badge variant={ticket.state === "Urgent" ? "error" : "info"}>{ticket.state}</Badge><Btn variant="secondary" size="sm" onClick={() => { setTickets(items => items.filter(item => item.id !== ticket.id)); setNotice(`${ticket.id} marked resolved.`); }}>Resolve</Btn></div>)}</section> : active === "flags" ? <section className="rounded-xl border border-slate-200 bg-white p-6"><h2 className="text-[17px] font-bold">Feature flags</h2><p className="mt-1 text-[12px] text-slate-500">Turn controlled product capabilities on or off before broad release.</p><div className="mt-6 divide-y divide-slate-100">{[{ id: "transfers", title: "Advanced stock transfers", sub: "Partial receiving and shipment tracking" }, { id: "loyalty", title: "Customer loyalty", sub: "Points, tiers and campaign tools" }, { id: "ai", title: "AI retail insights", sub: "Experimental business recommendations" }, { id: "api", title: "Partner API access", sub: "Controlled API keys for Scale plan" }].map(item => <div key={item.id} className="flex items-center justify-between py-4"><div><div className="text-[14px] font-semibold">{item.title}</div><div className="mt-1 text-[12px] text-slate-500">{item.sub}</div></div><Toggle checked={flags[item.id as keyof typeof flags]} onChange={value => { setFlags(current => ({ ...current, [item.id]: value })); setNotice(`${item.title} ${value ? "enabled" : "disabled"}.`); }} /></div>)}</div></section> : active === "audit" ? <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-200 p-5"><h2 className="text-[17px] font-bold">Platform audit log</h2><p className="mt-1 text-[12px] text-slate-500">Every high-risk action needs an actor, reason and immutable event record.</p></div>{["Super admin adjusted Growth location capacity", "Billing retry sent to Urban Mart", "Support ticket SUP-184 assigned to Farah", "Feature flag: Partner API access enabled"].map((event, index) => <div key={event} className="flex gap-4 border-b border-slate-100 p-5 last:border-0"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[12px] font-bold">{index + 1}</span><div><div className="text-[13px] font-medium">{event}</div><div className="mt-1 text-[11px] text-slate-500">Today · Super Admin · IP and justification recorded in production</div></div></div>)}</section> : <section className="rounded-xl border border-slate-200 bg-white p-7"><h2 className="text-[17px] font-bold">Revenue operations</h2><div className="mt-6 grid gap-4 md:grid-cols-3">{[{ label: "MRR", value: "৳ 18.6L" }, { label: "ARR", value: "৳ 2.23Cr" }, { label: "Net retention", value: "112%" }].map(item => <div key={item.label} className="rounded-xl bg-slate-50 p-5"><div className="text-[12px] text-slate-500">{item.label}</div><div className="mt-2 text-[24px] font-bold">{item.value}</div></div>)}</div><Btn className="mt-6" onClick={() => setNotice("Revenue export prepared in UI preview.")}>Export revenue report</Btn></section>;
  return <div className="flex h-[100dvh] bg-[#f7f8fb] text-slate-950"><aside className="flex w-[236px] shrink-0 flex-col bg-slate-950 p-4 text-white"><div className="border-b border-white/10 pb-5"><LandscapeLogo tone="light" size="panel" /><div className="mt-4 rounded-lg bg-white/10 px-3 py-2 text-[11px] font-semibold text-slate-300">PLATFORM CONTROL</div></div><nav className="mt-4 flex-1 space-y-1">{menu.map(item => <button key={item.id} onClick={() => onNavigate(item.id)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition ${active === item.id ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}><Icon d={icons[item.icon]} size={15} />{item.label}</button>)}</nav><button onClick={onExit} className="rounded-lg border border-white/15 px-3 py-2.5 text-[12px] font-semibold text-slate-300 hover:bg-white/10">← Return to branding</button></aside><main className="flex-1 overflow-y-auto"><header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-7"><div><div className="text-[14px] font-bold">Super Admin</div><div className="text-[11px] text-slate-500">Platform-wide operations and subscriptions</div></div><Badge variant="success" dot>All systems operational</Badge></header><div className="mx-auto max-w-[1280px] space-y-6 p-7"><WorkspacePageHeader eyebrow="SaaS control center" title={menu.find(item => item.id === active)?.label || "Platform"} description="Platform-level controls are isolated from every tenant workspace." />{notice && <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"><span>{notice}</span><button onClick={() => setNotice("")} className="font-bold">×</button></div>}{content}</div></main></div>;
}

export function SuperAdminControlCenter({
  state,
  onUpdateState,
  onResetState,
  onImpersonateTenant,
  onOpenStorefront,
  onExit,
  onNavigate,
  initialActive = "overview",
}: {
  state: PlatformState;
  onUpdateState: (updater: (prev: PlatformState) => PlatformState, noticeText: string, category?: AuditCategory, target?: string) => void;
  onResetState: () => void;
  onImpersonateTenant: (slug: string, route?: string) => void;
  onOpenStorefront: (slug: string) => void;
  onExit: () => void;
  onNavigate: (tab: string) => void;
  initialActive?: string;
}) {
  const [active, setActive] = useState(initialActive === "dashboard" ? "overview" : initialActive);
  const [notice, setNotice] = useState("");
  const [newTenantOpen, setNewTenantOpen] = useState(false);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(state.tenants[0]?.id || "selim");
  const [draftTenant, setDraftTenant] = useState({
    name: "",
    slug: "",
    slugEdited: false,
    owner: "",
    email: "",
    phone: "",
    city: "Dhaka",
    plan: "Growth" as string,
    initialState: "Awaiting review" as "Awaiting review" | "Active",
  });
  const [draftTicket, setDraftTicket] = useState({
    tenant: state.tenants[0]?.name || "Selim Electronics",
    subject: "",
    category: "Verification" as SupportTicket["category"],
    priority: "High" as SupportTicket["priority"],
    message: "",
  });
  const [readNotifications, setReadNotifications] = useState<string[]>(["content-ready"]);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [hoveredDockItem, setHoveredDockItem] = useState<{ label: string; badge: number; top: number } | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const dockAsideRef = useRef<HTMLElement>(null);

  const tenants = state.tenants;
  const tickets = state.tickets;
  const profile = state.profile;

  const nav: readonly [SuperAdminIconName, string][] = [
    ["overview", "Overview"], ["organisations", "Organisations"], ["verification", "Verification queue"],
    ["subscriptions", "Subscriptions"], ["plans", "Plans & limits"], ["features", "Feature flags"],
    ["content", "Website content"], ["support", "Support queue"], ["audit", "Audit log"], ["profile", "My profile"], ["settings", "Platform settings"],
  ];
  useEffect(() => setActive(initialActive === "dashboard" ? "overview" : initialActive), [initialActive]);
  useEffect(() => {
    document.body.classList.add("super-admin-canvas");
    return () => document.body.classList.remove("super-admin-canvas");
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
        setNotificationsOpen(false);
        setProfileOpen(false);
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
        searchInputRef.current?.blur();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inDesktopSearch = searchRef.current?.contains(target);
      const inMobileSearch = mobileSearchRef.current?.contains(target);
      if (!inDesktopSearch && !inMobileSearch) setCommandOpen(false);
      if (!notificationsRef.current?.contains(target)) setNotificationsOpen(false);
      if (!profileRef.current?.contains(target)) setProfileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const showToast = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(prev => prev === message ? "" : prev), 3600);
  };
  const go = (id: string) => { setActive(id); onNavigate(id); };
  const handleUpdateState = (updater: (prev: PlatformState) => PlatformState, noticeText: string, category: AuditCategory = "Security", target = "Platform") => {
    onUpdateState(updater, noticeText, category, target);
    showToast(noticeText);
  };
  const patchTenant = (id: string, patch: Partial<PlatformTenant>, auditAction: string, category: AuditCategory = "Tenant") => {
    const targetTenant = tenants.find(item => item.id === id);
    handleUpdateState(
      prev => ({
        ...prev,
        tenants: prev.tenants.map(item => (item.id === id ? { ...item, ...patch } : item)),
      }),
      auditAction,
      category,
      targetTenant?.name || id
    );
  };

  const pendingVerificationsCount = tenants.filter(item => item.verification !== "Verified").length;
  const openSupportCount = tickets.filter(item => item.status !== "Resolved").length;
  const overdueInvoicesCount = state.invoices.filter(item => item.status === "Overdue" || item.status === "Retrying").length;
  const notifications = [
    ...(pendingVerificationsCount > 0
      ? [{ id: "kyc-pending", title: `${pendingVerificationsCount} organisation(s) need KYC review`, detail: `${tenants.filter(t => t.verification !== "Verified").map(t => t.name).slice(0, 2).join(", ")} awaiting approval before activation.`, link: "verification", read: readNotifications.includes("kyc-pending") }]
      : []),
    ...(overdueInvoicesCount > 0
      ? [{ id: "billing-retry", title: `${overdueInvoicesCount} SSLCommerz invoice(s) need follow-up`, detail: `Gateway store ${state.gateway.storeId} (${state.gateway.environment}) has pending collection retries.`, link: "subscriptions", read: readNotifications.includes("billing-retry") }]
      : []),
    ...(openSupportCount > 0
      ? [{ id: "support-open", title: `${openSupportCount} open support ticket(s)`, detail: `${tickets.filter(t => t.status !== "Resolved")[0]?.tenant || "Tenant"} requires platform desk response.`, link: "support", read: readNotifications.includes("support-open") }]
      : []),
    { id: "content-ready", title: "Marketing & Guest App controls live", detail: "Changes in Website content update DevEngine POS landing & customer apps instantly.", link: "content", read: readNotifications.includes("content-ready") },
  ];

  const profileInitials = profile.name.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "HL";

  const createOrganisation = () => {
    const businessName = draftTenant.name.trim();
    if (!businessName) return;
    const cleanSlug = (draftTenant.slug || businessName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `tenant-${Date.now().toString().slice(-4)}`;
    const matchedPlan = state.plans.find(p => p.name === draftTenant.plan) || state.plans[1];
    const isActive = draftTenant.initialState === "Active";
    const newId = `${cleanSlug}-${Date.now().toString().slice(-4)}`;
    const maxBranches = matchedPlan.name === "Scale" ? 25 : matchedPlan.name === "Growth" ? 3 : 1;
    const maxRegisters = matchedPlan.name === "Scale" ? 50 : matchedPlan.name === "Growth" ? 8 : 2;
    const maxStaff = matchedPlan.name === "Scale" ? 120 : matchedPlan.name === "Growth" ? 10 : 3;
    const created: PlatformTenant = {
      id: newId,
      name: businessName,
      slug: cleanSlug,
      owner: draftTenant.owner.trim() || "Business Owner",
      email: draftTenant.email.trim() || `owner@${cleanSlug}.com`,
      phone: draftTenant.phone.trim() || "+880 1700 000000",
      city: draftTenant.city.trim() || "Dhaka",
      country: "Bangladesh",
      entityType: "sole-proprietorship",
      tradeLicense: isActive ? `TRAD/DNCC/${Date.now().toString().slice(-6)}` : "Pending submission",
      vatBin: isActive ? "Verified BIN" : "Pending submission",
      plan: matchedPlan.name,
      status: isActive ? "Active" : "Pending",
      verification: isActive ? "Verified" : "Awaiting review",
      verificationNote: isActive ? "Provisioned directly by Super Admin." : "Created from Super Admin · awaiting KYC review.",
      docs: { ownerId: isActive, tradeLicense: isActive, addressProof: isActive, taxCert: isActive },
      branches: 1,
      maxBranches,
      registers: 1,
      maxRegisters,
      staff: 1,
      maxStaff,
      skusCount: 0,
      monthlySalesBdt: 0,
      onlineOrdersCount: 0,
      mrr: matchedPlan.price === "Custom" ? "৳ 24,000" : matchedPlan.price,
      mrrNumeric: matchedPlan.priceNumeric || 0,
      access: isActive,
      maintenance: false,
      joinedAt: "Just now",
      modules: {
        posCheckout: true,
        multiBranch: matchedPlan.name !== "Starter",
        storefront: matchedPlan.name !== "Starter",
        delivery: matchedPlan.name !== "Starter",
        supplierPayables: true,
        customerCredit: true,
        advancedReports: matchedPlan.name === "Scale",
        guestAppAddon: false,
        sslcommerzOnline: true,
      },
      policy: {
        allowNegativeStock: false,
        requireAdjustmentApproval: true,
        allowCustomerDue: true,
        enforceTwoStepStaff: matchedPlan.name !== "Starter",
        invoicePrefix: `${cleanSlug.slice(0, 3).toUpperCase()}-2026`,
        lowStockThreshold: 5,
      },
    };
    handleUpdateState(
      prev => ({
        ...prev,
        tenants: [created, ...prev.tenants],
        invoices: [
          {
            id: `INV-${2410 + prev.invoices.length}`,
            tenantId: newId,
            tenantName: businessName,
            plan: matchedPlan.name,
            amount: matchedPlan.price === "Custom" ? "৳ 24,000" : matchedPlan.price,
            amountNumeric: matchedPlan.priceNumeric || 24000,
            dueDate: "Today",
            method: "SSLCommerz",
            status: isActive ? "Paid" : "Overdue",
            trxId: isActive ? `SSLC-SA-${Date.now().toString().slice(-6)}` : "PENDING",
          },
          ...prev.invoices,
        ],
      }),
      `Created organisation ${businessName} (/${cleanSlug})`,
      "Tenant",
      businessName
    );
    setSelectedId(newId);
    setNewTenantOpen(false);
    setDraftTenant({ name: "", slug: "", slugEdited: false, owner: "", email: "", phone: "", city: "Dhaka", plan: "Growth", initialState: "Awaiting review" });
    go("organisations");
  };

  const createSupportTicket = () => {
    if (!draftTicket.subject.trim()) return;
    const ticketId = `SUP-${1843 + tickets.length}`;
    const newItem: SupportTicket = {
      id: ticketId,
      tenant: draftTicket.tenant || tenants[0]?.name || "Selim Electronics",
      subject: draftTicket.subject.trim(),
      category: draftTicket.category,
      priority: draftTicket.priority,
      status: "Open",
      owner: profile.name,
      createdAt: "Just now",
      messages: [
        {
          author: profile.name,
          role: "Super Admin",
          text: draftTicket.message.trim() || `Platform service ticket logged for ${draftTicket.tenant}.`,
          time: "Just now",
        },
      ],
    };
    handleUpdateState(
      prev => ({ ...prev, tickets: [newItem, ...prev.tickets] }),
      `Created ticket ${ticketId} for ${newItem.tenant}`,
      "Support",
      newItem.tenant
    );
    setNewTicketOpen(false);
    setDraftTicket({ tenant: tenants[0]?.name || "Selim Electronics", subject: "", category: "Verification", priority: "High", message: "" });
    go("support");
  };

  const viewProps: SuperAdminViewProps = {
    state,
    selectedTenantId: selectedId,
    onSelectTenantId: setSelectedId,
    onNavigateTab: go,
    onOpenNewTenant: () => setNewTenantOpen(true),
    onOpenNewTicket: () => setNewTicketOpen(true),
    onImpersonateTenant,
    onOpenStorefront,
    onPatchTenant: patchTenant,
    onUpdateState: handleUpdateState,
    onResetState: () => {
      onResetState();
      showToast("Restored default platform state");
    },
  };

  const views: Record<string, React.ReactNode> = {
    overview: <OverviewView {...viewProps} />,
    organisations: <OrganisationsView {...viewProps} />,
    verification: <VerificationView {...viewProps} />,
    subscriptions: <SubscriptionsView {...viewProps} />,
    plans: <PlansView {...viewProps} />,
    features: <FeaturesView {...viewProps} />,
    content: <ContentView {...viewProps} />,
    support: <SupportView {...viewProps} />,
    audit: <AuditView {...viewProps} />,
    profile: <ProfileView {...viewProps} />,
    settings: <SettingsView {...viewProps} />,
  };
  const renderExecutiveAdminFrame = () => {
    const pageTitle = nav.find(item => item[0] === active)?.[1] || "Overview";
    const unread = notifications.filter(item => !item.read).length;
    const commandNavigation = nav.filter(([, label]) => label.toLowerCase().includes(commandQuery.toLowerCase()));
    const commandTenants = tenants.filter(item => `${item.name} ${item.owner} ${item.slug}`.toLowerCase().includes(commandQuery.toLowerCase())).slice(0, 4);
    const openSearch = () => {
      setCommandOpen(true);
      setNotificationsOpen(false);
      setProfileOpen(false);
    };
    const selectNotification = (id: string, link: string) => {
      setReadNotifications(prev => prev.includes(id) ? prev : [...prev, id]);
      setNotificationsOpen(false);
      go(link);
    };
    const navigateTo = (id: SuperAdminIconName) => {
      go(id);
      setMobileNavOpen(false);
    };
    const navGroups: { title: string; items: readonly [SuperAdminIconName, string][] }[] = [
      { title: "Workspace", items: nav.slice(0, 3) },
      { title: "Commercial", items: nav.slice(3, 6) },
      { title: "Operations", items: nav.slice(6) },
    ];
    const quickViews: readonly [SuperAdminIconName, string][] = [
      ["overview", "Command center"],
      ["organisations", "Tenant lifecycle"],
      ["verification", "Onboarding"],
      ["subscriptions", "Billing"],
      ["support", "Support"],
    ];

    const renderCommandResults = () => (
      <div className="max-h-[340px] overflow-y-auto p-1.5">
        <div className="flex items-center justify-between px-2.5 pb-1 pt-1.5">
          <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">Platform pages</p>
          {commandQuery && (
            <button
              type="button"
              onClick={() => { setCommandQuery(""); searchInputRef.current?.focus(); }}
              className="text-[10px] font-bold text-slate-500 hover:text-slate-900"
            >
              Clear
            </button>
          )}
        </div>
        {commandNavigation.length ? (
          commandNavigation.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => { go(id); setCommandOpen(false); setCommandQuery(""); }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${active === id ? "bg-slate-100 text-slate-950" : "text-slate-700 hover:bg-slate-50"}`}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <SuperAdminIcon name={id} size={15} />
              </span>
              <span className="text-[12px] font-bold text-slate-900">{label}</span>
              <span className="ml-auto text-[11px] font-medium text-slate-400">Open →</span>
            </button>
          ))
        ) : (
          <p className="px-3 py-3 text-[12px] text-slate-500">No platform pages match "{commandQuery}".</p>
        )}
        {commandTenants.length > 0 && (
          <>
            <p className="px-2.5 pb-1 pt-3 text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">Organisations</p>
            {commandTenants.map(tenant => (
              <button
                key={tenant.id}
                type="button"
                onClick={() => { setSelectedId(tenant.id); go("organisations"); setCommandOpen(false); setCommandQuery(""); }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950 text-[10px] font-black text-white">
                  {tenant.name.slice(0, 1)}
                </span>
                <span>
                  <b className="block text-[12px] text-slate-900">{tenant.name}</b>
                  <small className="text-[10px] text-slate-500">/{tenant.slug} · {tenant.plan}</small>
                </span>
                <span className="ml-auto text-[11px] text-slate-400">Inspect →</span>
              </button>
            ))}
          </>
        )}
      </div>
    );

    const renderDockContents = (compact: boolean) => (
      <>
        <div className={`flex items-center ${compact ? "justify-center pb-2" : "justify-between gap-2 px-1 pb-2.5"} border-b border-white/10`}>
          <button
            type="button"
            onClick={() => navigateTo("overview")}
            title={compact ? "DevEngine POS · Overview" : "Return to Overview"}
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] transition hover:border-white/30 hover:bg-white/10"
          >
            <img src={devEngineFaviconImg} alt="DevEngine POS" className="h-5 w-5 object-contain" />
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070E22]" title="Systems operational · 99.98%" />
          </button>
          {!compact && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] font-extrabold tracking-tight text-white">Control Dock</div>
              <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/75">99.98% Live</div>
            </div>
          )}
        </div>

        <nav aria-label="Super Admin navigation" className="my-2 min-h-0 flex-1 overflow-y-auto px-0.5">
          {navGroups.map((group, groupIndex) => (
            <div key={group.title} className={groupIndex > 0 ? "mt-2 pt-2 border-t border-white/10" : ""}>
              {!compact && (
                <p className="mb-1.5 px-2 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">{group.title}</p>
              )}
              <div className="space-y-1">
                {group.items.map(([id, label]) => {
                  const isActive = active === id;
                  const countBadge =
                    id === "verification" ? pendingVerificationsCount : id === "support" ? openSupportCount : 0;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigateTo(id)}
                      onMouseEnter={event => {
                        if (!compact || !dockAsideRef.current) return;
                        const buttonRect = event.currentTarget.getBoundingClientRect();
                        const asideRect = dockAsideRef.current.getBoundingClientRect();
                        setHoveredDockItem({
                          label,
                          badge: countBadge,
                          top: buttonRect.top - asideRect.top + buttonRect.height / 2,
                        });
                      }}
                      onMouseLeave={() => compact && setHoveredDockItem(null)}
                      aria-label={label}
                      className={[
                        "group relative flex w-full items-center transition-all duration-150",
                        compact
                          ? "mx-auto h-9 w-9 justify-center rounded-xl"
                          : "gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] font-semibold",
                        isActive
                          ? "bg-white text-slate-950 shadow-[0_6px_18px_-4px_rgba(255,255,255,0.28)]"
                          : "text-slate-300 hover:bg-white/[0.09] hover:text-white",
                      ].join(" ")}
                    >
                      <SuperAdminIcon name={id} size={16} strokeWidth={isActive ? 2.1 : 1.85} />
                      {!compact && <span className="truncate">{label}</span>}
                      {compact && countBadge > 0 && (
                        <span
                          className={[
                            "absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-black ring-2 ring-[#070E22]",
                            isActive ? "bg-slate-950 text-white" : "bg-white text-slate-950",
                          ].join(" ")}
                        >
                          {countBadge}
                        </span>
                      )}
                      {!compact && countBadge > 0 && (
                        <span
                          className={[
                            "ml-auto flex h-4 min-w-4 items-center justify-center rounded-full px-1.5 text-[9px] font-black",
                            isActive ? "bg-slate-950 text-white" : "bg-white/15 text-white",
                          ].join(" ")}
                        >
                          {countBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`flex ${compact ? "flex-col items-center gap-1.5 pt-2" : "items-center justify-between gap-2 pt-2.5"} border-t border-white/10`}>
          <button
            type="button"
            onClick={() => navigateTo("profile")}
            title={`${profile.name} (${profile.role})`}
            className={`flex items-center gap-2 rounded-xl transition ${compact ? "h-9 w-9 justify-center hover:bg-white/10" : "min-w-0 flex-1 px-1.5 py-1 hover:bg-white/10"}`}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[10px] font-black text-slate-950">
              {profileInitials}
            </span>
            {!compact && (
              <span className="min-w-0 text-left">
                <b className="block truncate text-[11px] font-bold text-white">{profile.name}</b>
                <small className="block truncate text-[9px] text-slate-400">{profile.role}</small>
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => { setDockExpanded(value => !value); setHoveredDockItem(null); }}
            title={dockExpanded ? "Compact floating dock" : "Expand floating dock"}
            aria-label={dockExpanded ? "Compact floating dock" : "Expand floating dock"}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-slate-300 transition hover:border-white/30 hover:bg-white/15 hover:text-white lg:flex"
          >
            <SuperAdminIcon name={dockExpanded ? "chevronLeft" : "chevronRight"} size={14} />
          </button>
        </div>
      </>
    );

    return <div className="super-admin-executive min-h-[100dvh] bg-[#f4f6f9] text-slate-950">
      {/* Compact Floating Obsidian Pill Dock (Desktop) — Centered, not top-to-bottom */}
      <aside
        ref={dockAsideRef}
        onMouseLeave={() => setHoveredDockItem(null)}
        className={[
          "fixed left-4 top-1/2 z-30 hidden max-h-[calc(100dvh-136px)] -translate-y-1/2 flex-col rounded-[26px] border border-slate-800/80 bg-[#070E22]/95 text-white shadow-[0_24px_56px_-14px_rgba(2,6,23,0.5)] backdrop-blur-xl transition-all duration-200 lg:flex",
          dockExpanded ? "w-[228px] p-3" : "w-[62px] px-2 py-3",
        ].join(" ")}
      >
        {renderDockContents(!dockExpanded)}
        {!dockExpanded && hoveredDockItem && (
          <div
            style={{ top: hoveredDockItem.top }}
            className="pointer-events-none absolute left-[calc(100%+12px)] z-50 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-800 bg-[#070E22] px-3 py-1.5 text-[12px] font-bold text-white shadow-xl"
          >
            <span>{hoveredDockItem.label}</span>
            {hoveredDockItem.badge > 0 && (
              <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                {hoveredDockItem.badge}
              </span>
            )}
          </div>
        )}
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <aside className="relative z-10 m-3 flex max-h-[calc(100dvh-24px)] w-[256px] max-w-[82vw] flex-col self-center rounded-[26px] border border-white/15 bg-[#070E22] p-3.5 text-white shadow-2xl">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setMobileNavOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white"
              >
                <SuperAdminIcon name="x" size={16} />
              </button>
            </div>
            {renderDockContents(false)}
          </aside>
        </div>
      )}

      <div className={`min-h-[100dvh] transition-all duration-200 ${dockExpanded ? "lg:pl-[256px]" : "lg:pl-[88px]"}`}>
        <div className="mx-auto max-w-[1380px] px-4 pt-3 sm:px-6 lg:px-8">
          <header className="sticky top-3 z-40 overflow-visible rounded-2xl border border-slate-200/90 bg-white/95 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)] backdrop-blur-md">
            <div className="flex h-[58px] items-center justify-between gap-3 px-3.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Open menu"
                  onClick={() => setMobileNavOpen(true)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 transition hover:bg-slate-100 lg:hidden"
                >
                  <SuperAdminIcon name="menu" size={16} />
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  title="Return to DevEngine POS site"
                  className="hidden shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-100 sm:flex"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950 text-[11px] font-black text-white">
                    DE
                  </span>
                  <span className="text-[13px] font-bold tracking-tight text-slate-950">DevEngine</span>
                </button>
                <span className="hidden h-5 w-px bg-slate-200 sm:block" />
                <div className="flex min-w-0 items-center gap-2">
                  <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 md:inline-block">
                    Super Admin
                  </span>
                  <h1 className="truncate text-[14px] font-bold tracking-tight text-slate-950">{pageTitle}</h1>
                </div>
              </div>

              {/* Centered Compact Search */}
              <div ref={searchRef} className="relative mx-2 hidden w-full max-w-[360px] flex-1 lg:block">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <SuperAdminIcon name="search" size={14} />
                </span>
                <input
                  ref={searchInputRef}
                  value={commandQuery}
                  onFocus={openSearch}
                  onClick={openSearch}
                  onChange={event => { setCommandQuery(event.target.value); openSearch(); }}
                  placeholder="Search tenants, queues or pages…"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/90 py-1.5 pl-8 pr-12 text-[12px] font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-950 focus:bg-white focus:ring-2 focus:ring-slate-950/10"
                />
                {commandOpen ? (
                  <button
                    type="button"
                    onClick={() => { setCommandOpen(false); setCommandQuery(""); searchInputRef.current?.blur(); }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-950"
                  >
                    Esc
                  </button>
                ) : (
                  <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    ⌘K
                  </kbd>
                )}

                {commandOpen && (
                  <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_48px_-12px_rgba(15,23,42,0.18)]">
                    {renderCommandResults()}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  aria-label="Open command search"
                  onClick={openSearch}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 lg:hidden"
                >
                  <SuperAdminIcon name="search" size={15} />
                </button>

                <span className="hidden items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 xl:inline-flex">
                  <i className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Live
                </span>

                <button
                  type="button"
                  onClick={() => setNewTenantOpen(true)}
                  className="hidden items-center gap-1 rounded-lg bg-slate-950 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-slate-800 md:inline-flex"
                >
                  <SuperAdminIcon name="plus" size={14} strokeWidth={2.2} />
                  New tenant
                </button>

                <div ref={notificationsRef} className="relative">
                  <button
                    type="button"
                    aria-label="Open notifications"
                    onClick={() => { setNotificationsOpen(value => !value); setProfileOpen(false); setCommandOpen(false); }}
                    className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
                  >
                    <SuperAdminIcon name="bell" size={15} />
                    {unread > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-950 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                        {unread}
                      </span>
                    )}
                  </button>
                  {notificationsOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(370px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                        <div>
                          <b className="block text-[13px] text-slate-950">Notifications</b>
                          <small className="text-[11px] text-slate-500">{unread ? `${unread} need your attention` : "You are all caught up"}</small>
                        </div>
                        <button type="button" onClick={() => setReadNotifications(notifications.map(item => item.id))} className="text-[11px] font-semibold text-slate-600 hover:text-slate-950">Mark all read</button>
                      </div>
                      <div className="max-h-[340px] overflow-y-auto p-2">
                        {notifications.map(item => (
                          <button key={item.id} type="button" onClick={() => selectNotification(item.id, item.link)} className={`w-full rounded-xl p-3 text-left transition hover:bg-slate-50 ${item.read ? "opacity-65" : "bg-slate-50/80"}`}>
                            <span className="flex gap-3">
                              <i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? "bg-slate-300" : "bg-slate-950"}`} />
                              <span>
                                <b className="block text-[12px] text-slate-900">{item.title}</b>
                                <small className="mt-1 block text-[11px] leading-relaxed text-slate-500">{item.detail}</small>
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                      <button type="button" onClick={() => { setNotificationsOpen(false); go("audit"); }} className="w-full border-t border-slate-100 px-4 py-2.5 text-left text-[12px] font-semibold text-slate-700 hover:bg-slate-50">View notification history →</button>
                    </div>
                  )}
                </div>

                <div ref={profileRef} className="relative">
                  <button
                    type="button"
                    onClick={() => { setProfileOpen(value => !value); setNotificationsOpen(false); setCommandOpen(false); }}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-2 text-left transition hover:bg-slate-50"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-950 text-[10px] font-bold text-white">
                      {profileInitials}
                    </span>
                    <span className="hidden max-w-[110px] truncate text-[12px] font-semibold text-slate-900 sm:block">
                      {profile.name}
                    </span>
                    <SuperAdminIcon name="chevronDown" size={12} className="text-slate-400" />
                  </button>
                  {profileOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[250px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
                      <div className="border-b border-slate-100 px-3 py-2.5">
                        <b className="block text-[12px] text-slate-950">{profile.name}</b>
                        <small className="mt-0.5 block text-[11px] text-slate-500">{profile.role} · {profile.email}</small>
                      </div>
                      <button type="button" onClick={() => { setProfileOpen(false); go("profile"); }} className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-slate-800 hover:bg-slate-50"><SuperAdminIcon name="profile" size={14} className="text-slate-500" />Manage profile &amp; security</button>
                      <button type="button" onClick={() => { setProfileOpen(false); go("settings"); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-slate-800 hover:bg-slate-50"><SuperAdminIcon name="settings" size={14} className="text-slate-500" />Platform settings</button>
                      <button type="button" onClick={() => { setProfileOpen(false); go("audit"); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-slate-800 hover:bg-slate-50"><SuperAdminIcon name="audit" size={14} className="text-slate-500" />View my activity</button>
                      <button type="button" onClick={() => { setProfileOpen(false); onExit(); }} className="mt-1 flex w-full items-center gap-2.5 rounded-xl border-t border-slate-100 px-3 py-2 text-left text-[12px] font-semibold text-slate-600 hover:bg-slate-50"><SuperAdminIcon name="logout" size={14} className="text-slate-400" />Exit Super Admin</button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onExit}
                  title="Exit to website"
                  className="hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 sm:inline-flex"
                >
                  <SuperAdminIcon name="logout" size={12} />
                  Exit
                </button>
              </div>
            </div>

            {commandOpen && (
              <div ref={mobileSearchRef} className="border-t border-slate-200 bg-white p-3 lg:hidden">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <SuperAdminIcon name="search" size={15} className="text-slate-400" />
                  <input
                    value={commandQuery}
                    onChange={event => setCommandQuery(event.target.value)}
                    placeholder="Type a module or business name…"
                    className="w-full bg-transparent text-[12px] text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  <button type="button" onClick={() => { setCommandOpen(false); setCommandQuery(""); }} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Esc</button>
                </div>
                <div className="mt-2 rounded-xl border border-slate-100 bg-white">
                  {renderCommandResults()}
                </div>
              </div>
            )}
          </header>

          {/* Compact Quick Switch Strip aligned directly with content */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {quickViews.map(([id, label]) => {
                const isCurrent = active === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => go(id)}
                    className={[
                      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[12px] font-medium transition",
                      isCurrent
                        ? "bg-slate-950 text-white shadow-xs"
                        : "border border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950",
                    ].join(" ")}
                  >
                    <SuperAdminIcon name={id} size={13} className={isCurrent ? "text-white" : "text-slate-500"} />
                    {label}
                  </button>
                );
              })}
            </div>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:inline">
              {tenants.length} organisations · {pendingVerificationsCount} KYC pending · SSLCommerz {state.gateway.environment}
            </span>
          </div>
        </div>

        <main className="mx-auto max-w-[1380px] px-4 pb-10 pt-5 sm:px-6 lg:px-8">{notice && <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] font-medium text-emerald-800"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}{views[active] || views.overview}</main>
      </div>
      <Modal open={newTenantOpen} onClose={() => setNewTenantOpen(false)} title="Create organisation" size="md">
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-slate-500">Provision a tenant workspace with isolated database scope, plan entitlements, and POS module configuration.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Business name"
              value={draftTenant.name}
              onChange={event => {
                const nextName = event.target.value;
                setDraftTenant(prev => ({
                  ...prev,
                  name: nextName,
                  slug: prev.slugEdited ? prev.slug : nextName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
                }));
              }}
              placeholder="e.g. Dhaka Gadget Hub"
            />
            <Input
              label="Workspace slug"
              value={draftTenant.slug}
              onChange={event => setDraftTenant(prev => ({ ...prev, slugEdited: true, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") }))}
              placeholder="dhaka-gadget-hub"
            />
            <Input label="Owner full name" value={draftTenant.owner} onChange={event => setDraftTenant(prev => ({ ...prev, owner: event.target.value }))} placeholder="Md. Tariqul Islam" />
            <Input label="Owner email" type="email" value={draftTenant.email} onChange={event => setDraftTenant(prev => ({ ...prev, email: event.target.value }))} placeholder="owner@business.com" />
            <Input label="Phone" value={draftTenant.phone} onChange={event => setDraftTenant(prev => ({ ...prev, phone: event.target.value }))} placeholder="+880 1711-000000" />
            <Input label="City" value={draftTenant.city} onChange={event => setDraftTenant(prev => ({ ...prev, city: event.target.value }))} placeholder="Dhaka" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Plan"
              value={draftTenant.plan}
              onChange={val => setDraftTenant(prev => ({ ...prev, plan: val }))}
              options={state.plans.map(p => ({ value: p.name, label: `${p.name} (${p.price})` }))}
            />
            <SelectField
              label="Initial state"
              value={draftTenant.initialState}
              onChange={val => setDraftTenant(prev => ({ ...prev, initialState: val as "Awaiting review" | "Active" }))}
              options={[{ value: "Awaiting review", label: "Pending verification" }, { value: "Active", label: "Active immediately" }]}
            />
          </div>
          <div className="flex justify-end gap-3 pt-3">
            <Btn variant="secondary" onClick={() => setNewTenantOpen(false)}>Cancel</Btn>
            <Btn onClick={createOrganisation} disabled={!draftTenant.name.trim()}>Create organisation</Btn>
          </div>
        </div>
      </Modal>
      <Modal open={newTicketOpen} onClose={() => setNewTicketOpen(false)} title="Create support ticket" size="md">
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-slate-500">Log a support request against an organisation workspace for billing, POS hardware, KYC, or feature support.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Organisation"
              value={draftTicket.tenant}
              onChange={val => setDraftTicket(prev => ({ ...prev, tenant: val }))}
              options={tenants.map(t => ({ value: t.name, label: t.name }))}
            />
            <SelectField
              label="Category"
              value={draftTicket.category}
              onChange={val => setDraftTicket(prev => ({ ...prev, category: val as SupportTicket["category"] }))}
              options={[
                { value: "Verification", label: "Verification & KYC" },
                { value: "POS & Hardware", label: "POS & Hardware" },
                { value: "Billing & SSLCommerz", label: "Billing & SSLCommerz" },
                { value: "Branches & Stock", label: "Branches & Stock" },
                { value: "Storefront", label: "Storefront" },
              ]}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1.4fr_0.6fr]">
            <Input label="Subject" value={draftTicket.subject} onChange={event => setDraftTicket(prev => ({ ...prev, subject: event.target.value }))} placeholder="e.g. Thermal printer setup on Counter 02" />
            <SelectField
              label="Priority"
              value={draftTicket.priority}
              onChange={val => setDraftTicket(prev => ({ ...prev, priority: val as SupportTicket["priority"] }))}
              options={[{ value: "Urgent", label: "Urgent" }, { value: "High", label: "High" }, { value: "Normal", label: "Normal" }, { value: "Low", label: "Low" }]}
            />
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-slate-700">Initial note</span>
            <textarea
              rows={3}
              value={draftTicket.message}
              onChange={event => setDraftTicket(prev => ({ ...prev, message: event.target.value }))}
              placeholder="Describe the issue and next steps..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[13px] outline-none focus:border-slate-950"
            />
          </label>
          <div className="flex justify-end gap-3 pt-3">
            <Btn variant="secondary" onClick={() => setNewTicketOpen(false)}>Cancel</Btn>
            <Btn onClick={createSupportTicket} disabled={!draftTicket.subject.trim()}>Submit ticket</Btn>
          </div>
        </div>
      </Modal>
    </div>;
  };
  return renderExecutiveAdminFrame();
}

export function PlatformConsole({ onExit, onNavigate, initialActive = "overview" }: { onExit: () => void; onNavigate: (tab: string) => void; initialActive?: string }) {
  const [active, setActive] = useState(initialActive);
  useEffect(() => setActive(initialActive), [initialActive]);
  useEffect(() => {
    const routeForTab: Record<string, string> = { overview: "dashboard", organisations: "organizations", verification: "verification", plans: "plans", revenue: "revenue", support: "support", website: "website", flags: "settings", audit: "audit" };
    onNavigate(routeForTab[active] || active);
  }, [active]);
  if (active !== "overview") return <PlatformAdminModule active={active} onNavigate={setActive} onExit={onExit} />;
  const menu = [{ id: "overview", label: "Overview", icon: "dashboard" }, { id: "organisations", label: "Organisations", icon: "suppliers" }, { id: "verification", label: "Verification queue", icon: "shield" }, { id: "plans", label: "Plans & billing", icon: "wallet" }, { id: "revenue", label: "Revenue", icon: "finance" }, { id: "support", label: "Support queue", icon: "notifications" }, { id: "website", label: "Website content", icon: "info" }, { id: "flags", label: "Feature flags", icon: "sliders" }, { id: "audit", label: "Audit log", icon: "activity" }];
  return <div className="flex h-[100dvh] bg-[#f7f8fb] text-slate-950"><aside className="flex w-[236px] shrink-0 flex-col bg-slate-950 p-4 text-white"><div className="border-b border-white/10 pb-5"><LandscapeLogo tone="light" size="panel" /><div className="mt-4 rounded-lg bg-white/10 px-3 py-2 text-[11px] font-semibold text-slate-300">PLATFORM CONTROL</div></div><nav className="mt-4 flex-1 space-y-1">{menu.map(item => <button key={item.id} onClick={() => setActive(item.id)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition ${active === item.id ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}><Icon d={icons[item.icon]} size={15} />{item.label}</button>)}</nav><button onClick={onExit} className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2.5 text-[12px] font-semibold text-slate-300 hover:bg-white/10">← Return to branding</button></aside><main className="flex-1 overflow-y-auto"><header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-7"><div><div className="text-[14px] font-bold">Super Admin</div><div className="text-[11px] text-slate-500">Platform-wide operations and subscriptions</div></div><div className="flex items-center gap-3"><Badge variant="success" dot>All systems operational</Badge><div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950 text-[11px] font-bold text-white">SA</div></div></header><div className="mx-auto max-w-[1380px] space-y-6 p-7"><WorkspacePageHeader eyebrow="SaaS control center" title={menu.find(item => item.id === active)?.label || "Overview"} description="Monitor tenants, subscriptions, revenue and platform health from one secure workspace." action={<Btn iconLeft={<Icon d={icons.plus} size={14} />}>Add organisation</Btn>} />{active === "overview" ? <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[{ label: "Monthly recurring revenue", value: "৳ 18.6L", note: "+12.4% vs last month" }, { label: "Active organisations", value: "248", note: "17 in trial" }, { label: "Payment collection", value: "98.2%", note: "6 invoices overdue" }, { label: "Platform availability", value: "99.98%", note: "Last 30 days" }].map(card => <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="text-[11px] font-medium text-slate-500">{card.label}</div><div className="mt-3 text-[28px] font-bold tracking-tight">{card.value}</div><div className="mt-2 text-[11px] text-emerald-600">{card.note}</div></div>)}</div><div className="grid gap-5 xl:grid-cols-[1.3fr_0.7fr]"><section className="rounded-xl border border-slate-200 bg-white"><div className="flex justify-between border-b border-slate-200 p-5"><div><h2 className="text-[15px] font-semibold">Organisation growth</h2><p className="mt-1 text-[12px] text-slate-500">New paid organisations and trial conversion.</p></div><Badge variant="info">30 days</Badge></div><div className="flex h-[250px] items-end gap-2 px-6 pb-6 pt-10">{[44,58,52,74,63,86,91,78,105,112,98,127].map((height, index) => <div key={index} className="flex-1 rounded-t-md bg-slate-950/90" style={{ height: `${height * 1.5}px` }} />)}</div></section><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-[15px] font-semibold">Action center</h2><div className="mt-4 space-y-3">{[{ title: "6 payment retries due", text: "Protect subscription revenue", tone: "warning" }, { title: "4 onboarding reviews", text: "New enterprise requests", tone: "info" }, { title: "2 elevated support tickets", text: "Requires response today", tone: "error" }].map(item => <div key={item.title} className="flex gap-3 rounded-lg bg-slate-50 p-3"><span className={`mt-1 h-2 w-2 rounded-full ${item.tone === "warning" ? "bg-amber-500" : item.tone === "error" ? "bg-red-500" : "bg-blue-500"}`} /><div><div className="text-[13px] font-semibold">{item.title}</div><div className="mt-0.5 text-[11px] text-slate-500">{item.text}</div></div></div>)}</div></section></div><section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b border-slate-200 p-5"><div><h2 className="text-[15px] font-semibold">Organisation health</h2><p className="mt-1 text-[12px] text-slate-500">Latest customer and subscription activity.</p></div><Btn variant="ghost" size="sm">View all</Btn></div>{[{ name: "Selim Electronics", plan: "Growth", locations: "3 locations", status: "Active", mrr: "৳ 5,900" }, { name: "Nova Homeware", plan: "Scale", locations: "11 locations", status: "Active", mrr: "৳ 24,000" }, { name: "Urban Mart", plan: "Starter", locations: "1 location", status: "Trial", mrr: "৳ 0" }].map(row => <div key={row.name} className="grid grid-cols-[1.4fr_0.8fr_0.8fr_0.6fr_0.6fr] gap-3 border-b border-slate-100 px-5 py-4 text-[13px] last:border-0"><span className="font-semibold">{row.name}</span><span className="text-slate-600">{row.plan}</span><span className="text-slate-600">{row.locations}</span><span><Badge variant={row.status === "Active" ? "success" : "info"}>{row.status}</Badge></span><span className="text-right font-semibold">{row.mrr}</span></div>)}</section></> : <section className="rounded-xl border border-slate-200 bg-white p-8"><div className="flex h-[360px] flex-col items-center justify-center text-center"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700"><Icon d={icons[menu.find(item => item.id === active)?.icon || "dashboard"]} size={23} /></span><h2 className="mt-5 text-[19px] font-bold">{menu.find(item => item.id === active)?.label} workspace</h2><p className="mt-2 max-w-md text-[13px] leading-relaxed text-slate-500">This UI establishes the platform-level route and control surface. The final implementation will connect its data, approvals, audit trail and permission boundaries to the backend.</p><Btn className="mt-5">Configure module</Btn></div></section>}</div></main></div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// APP SHELL
// ══════════════════════════════════════════════════════════════════════════════
