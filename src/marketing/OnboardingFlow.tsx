import appIconImg from "../../asstes/images/Selim-Electronics-App-Icon.png";
import { AuthCard } from "./brand";
import { Btn, Input } from "../ui/legacy/primitives";
import { Icon, icons } from "../ui/legacy/icons";
import { SelectField, Toggle } from "../ui/legacy/blocks";
import { useState } from "react";

export type StepStatus = "pending" | "done" | "skipped";

export const STEP_LABELS = [
  "Business Profile",
  "Store Information",
  "Product Catalog",
  "Employees",
  "Payment Settings",
] as const;

export function StepDot({ status, active }: { status: StepStatus; active: boolean }) {
  const base = "h-5 w-5 rounded-full flex items-center justify-center shrink-0 border transition-all";
  if (status === "done") return (
    <div className={`${base} bg-[var(--foreground)] border-[var(--foreground)]`}>
      <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4L3.5 6.5L9 1" stroke="var(--background)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
  );
  if (status === "skipped") return (
    <div className={`${base} border-[var(--border)] bg-[var(--secondary)]`}>
      <span className="text-[9px] text-[var(--muted-foreground)]">—</span>
    </div>
  );
  return (
    <div className={`${base} ${active ? "border-[var(--foreground)] bg-[var(--foreground)]" : "border-[var(--border)]"}`}>
      {active && <span className="h-1.5 w-1.5 rounded-full bg-[var(--background)]" />}
    </div>
  );
}

export function OnboardingProgress({ statuses, current, onJump }: {
  statuses: StepStatus[]; current: number; onJump: (i: number) => void;
}) {
  const doneCount = statuses.filter(s => s === "done" || s === "skipped").length;
  const pct = Math.round((doneCount / 5) * 100);
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">{doneCount} of 5 steps complete</span>
        <span className="text-[11px] text-[var(--muted-foreground)]">{pct}%</span>
      </div>
      <div className="h-1 rounded-full bg-[var(--secondary)] overflow-hidden mb-4">
        <div className="h-full rounded-full bg-[var(--foreground)] transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="space-y-1.5">
        {STEP_LABELS.map((label, i) => {
          const st = statuses[i];
          const isActive = i === current;
          const canClick = st !== "pending" || i <= current;
          return (
            <button key={label} disabled={!canClick} onClick={() => canClick && onJump(i)}
              className={`w-full flex items-center gap-3 py-2 px-2.5 rounded-lg border text-left transition-colors ${isActive ? "border-[var(--foreground)] bg-[var(--secondary)]" : "border-transparent hover:border-[var(--border)] hover:bg-[var(--secondary)]"} ${!canClick ? "cursor-default" : "cursor-pointer"}`}>
              <StepDot status={isActive ? "pending" : st} active={isActive} />
              <span className={`text-[13px] ${isActive ? "font-semibold text-[var(--foreground)]" : st === "done" ? "text-[var(--muted-foreground)] line-through" : st === "skipped" ? "text-[var(--muted-foreground)] italic" : "text-[var(--muted-foreground)]"}`}>{label}</span>
              {st === "skipped" && !isActive && <span className="ml-auto text-[10px] text-[var(--muted-foreground)]">Skipped</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function OnboardingFlow({ onFinish }: { onFinish: () => void }) {
  const [current, setCurrent] = useState(0);
  const [statuses, setStatuses] = useState<StepStatus[]>(["pending","pending","pending","pending","pending"]);
  const [complete, setComplete] = useState(false);

  // Per-step form state (minimal — real values go to Settings after login)
  const [biz, setBiz] = useState({ name: "Selim Electronics", phone: "01712 345678", email: "info@selimelectronics.com", city: "Dhaka" });
  const [store, setStore] = useState({ name: "Main Store", address: "Bangla Bazar, Dhaka", openTime: "09:00", closeTime: "21:00" });
  const [catalog, setCatalog] = useState({ category: "Electronics", lowStock: "10" });
  const [emp, setEmp] = useState({ name: "", phone: "", role: "Cashier" });
  const [pay, setPay] = useState({ defaultMethod: "Cash", sslEnabled: true });

  const advance = (skipped = false) => {
    const next = [...statuses];
    next[current] = skipped ? "skipped" : "done";
    setStatuses(next);
    if (current === 4) { setComplete(true); } else { setCurrent(current + 1); }
  };

  const jump = (i: number) => { setCurrent(i); setComplete(false); };

  const SkipLink = () => (
    <div className="text-center mt-3">
      <button onClick={() => advance(true)} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors underline underline-offset-2">
        Skip for now
      </button>
      <div className="text-[11px] text-[var(--muted-foreground)] mt-1">You can complete this later in Settings.</div>
    </div>
  );

  if (complete) {
    return (
      <AuthCard>
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-[var(--foreground)] mb-4">
            <svg width="22" height="18" viewBox="0 0 22 18" fill="none"><path d="M1 9L7.5 15.5L21 1" stroke="var(--background)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <h2 className="text-[17px] font-bold text-[var(--foreground)] tracking-tight mb-1">Setup complete</h2>
          <p className="text-[12px] text-[var(--muted-foreground)]">Selim Electronics is ready to use.</p>
        </div>
        <div className="space-y-1.5 mb-6">
          {STEP_LABELS.map((label, i) => (
            <div key={label} className="flex items-center gap-3 py-2 px-2.5 rounded-lg border border-[var(--border)]">
              <StepDot status={statuses[i]} active={false} />
              <span className={`text-[13px] ${statuses[i] === "done" ? "text-[var(--foreground)] font-medium" : "text-[var(--muted-foreground)] italic"}`}>{label}</span>
              <span className="ml-auto text-[11px] text-[var(--muted-foreground)]">{statuses[i] === "done" ? "Complete" : "Skipped"}</span>
            </div>
          ))}
        </div>
        {statuses.some(s => s === "skipped") && (
          <div className="mb-4 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
            Skipped steps can be completed anytime from <strong className="text-[var(--foreground)]">Settings</strong>.
          </div>
        )}
        <Btn variant="primary" className="w-full" onClick={onFinish} iconRight={<Icon d={icons.arrowRight} size={14} />}>Go to Dashboard</Btn>
      </AuthCard>
    );
  }

  const renderStep = () => {
    switch (current) {
      case 0: return (
        <>
          <OnboardingProgress statuses={statuses} current={current} onJump={jump} />
          <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-1 tracking-tight">Business Profile</h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mb-4">Basic information about your business.</p>
          <div className="space-y-3 mb-5">
            <Input label="Business Name" value={biz.name} onChange={e => setBiz(p => ({ ...p, name: e.target.value }))} />
            <Input label="Phone" value={biz.phone} onChange={e => setBiz(p => ({ ...p, phone: e.target.value }))} />
            <Input label="Email" type="email" value={biz.email} onChange={e => setBiz(p => ({ ...p, email: e.target.value }))} />
            <Input label="City" value={biz.city} onChange={e => setBiz(p => ({ ...p, city: e.target.value }))} />
          </div>
          <Btn variant="primary" className="w-full" onClick={() => advance(false)} iconRight={<Icon d={icons.arrowRight} size={14} />}>Save & Continue</Btn>
          <SkipLink />
        </>
      );
      case 1: return (
        <>
          <OnboardingProgress statuses={statuses} current={current} onJump={jump} />
          <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-1 tracking-tight">Store Information</h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mb-4">Details about your primary store location.</p>
          <div className="space-y-3 mb-5">
            <Input label="Store Name" value={store.name} onChange={e => setStore(p => ({ ...p, name: e.target.value }))} />
            <Input label="Address" value={store.address} onChange={e => setStore(p => ({ ...p, address: e.target.value }))} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Opening" type="time" value={store.openTime} onChange={e => setStore(p => ({ ...p, openTime: e.target.value }))} />
              <Input label="Closing" type="time" value={store.closeTime} onChange={e => setStore(p => ({ ...p, closeTime: e.target.value }))} />
            </div>
          </div>
          <Btn variant="primary" className="w-full" onClick={() => advance(false)} iconRight={<Icon d={icons.arrowRight} size={14} />}>Save & Continue</Btn>
          <SkipLink />
        </>
      );
      case 2: return (
        <>
          <OnboardingProgress statuses={statuses} current={current} onJump={jump} />
          <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-1 tracking-tight">Product Catalog</h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mb-4">Configure your catalog defaults. You can add products after setup.</p>
          <div className="space-y-3 mb-4">
            <SelectField label="Primary category" value={catalog.category} onChange={v => setCatalog(p => ({ ...p, category: v }))} options={[{ value: "Electronics", label: "Electronics" }, { value: "Lighting", label: "Lighting" }, { value: "Fans", label: "Fans" }, { value: "Cables & Accessories", label: "Cables & Accessories" }]} />
            <Input label="Low stock alert threshold" value={catalog.lowStock} onChange={e => setCatalog(p => ({ ...p, lowStock: e.target.value }))} />
          </div>
          <div className="mb-5 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
            Add your products from <strong className="text-[var(--foreground)]">Products → Add Product</strong> after completing setup.
          </div>
          <Btn variant="primary" className="w-full" onClick={() => advance(false)} iconRight={<Icon d={icons.arrowRight} size={14} />}>Save & Continue</Btn>
          <SkipLink />
        </>
      );
      case 3: return (
        <>
          <OnboardingProgress statuses={statuses} current={current} onJump={jump} />
          <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-1 tracking-tight">Employees</h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mb-4">Invite your first staff member. You can add more later.</p>
          <div className="space-y-3 mb-4">
            <Input label="Full Name" value={emp.name} onChange={e => setEmp(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Mahbub Rahman" />
            <Input label="Phone" value={emp.phone} onChange={e => setEmp(p => ({ ...p, phone: e.target.value }))} placeholder="01712 345678" />
            <SelectField label="Role" value={emp.role} onChange={v => setEmp(p => ({ ...p, role: v }))} options={[{ value: "Manager", label: "Manager" }, { value: "Cashier", label: "Cashier" }, { value: "Inventory Staff", label: "Inventory Staff" }, { value: "Delivery Staff", label: "Delivery Staff" }]} />
          </div>
          <div className="mb-5 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
            Manage all employees and permissions from <strong className="text-[var(--foreground)]">Employees</strong> after setup.
          </div>
          <Btn variant="primary" className="w-full" onClick={() => advance(false)} iconRight={<Icon d={icons.arrowRight} size={14} />}>Save & Continue</Btn>
          <SkipLink />
        </>
      );
      case 4: return (
        <>
          <OnboardingProgress statuses={statuses} current={current} onJump={jump} />
          <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-1 tracking-tight">Payment Settings</h2>
          <p className="text-[12px] text-[var(--muted-foreground)] mb-4">Configure how you accept payments.</p>
          <div className="space-y-3 mb-4">
            <SelectField label="Default payment method" value={pay.defaultMethod} onChange={v => setPay(p => ({ ...p, defaultMethod: v }))} options={[{ value: "Cash", label: "Cash" }, { value: "bKash", label: "bKash" }, { value: "Nagad", label: "Nagad" }, { value: "Bank", label: "Bank Transfer" }]} />
            <div className="flex items-center justify-between py-2.5 px-3 rounded-lg border border-[var(--border)]">
              <div>
                <div className="text-[13px] font-medium text-[var(--foreground)]">SSLCommerz</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">Online customer payments</div>
              </div>
              <Toggle checked={pay.sslEnabled} onChange={v => setPay(p => ({ ...p, sslEnabled: v }))} />
            </div>
          </div>
          <div className="mb-5 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
            SSLCommerz credentials can be added from <strong className="text-[var(--foreground)]">Settings → Payments</strong>.
          </div>
          <Btn variant="primary" className="w-full" onClick={() => advance(false)} iconRight={<Icon d={icons.arrowRight} size={14} />}>Finish Setup</Btn>
          <SkipLink />
        </>
      );
    }
  };

  return (
    <div className="w-full max-w-[540px]">
      <div className="mb-7 text-center">
        <img src={appIconImg} alt="Selim Electronics" className="h-14 w-14 rounded-2xl shadow-lg mx-auto mb-4" />
        <div className="text-[18px] font-bold tracking-[0.05em] text-[var(--foreground)]">SELIM ELECTRONICS</div>
        <div className="text-[14px] text-[var(--muted-foreground)] mt-1">Let&apos;s set up your retail workspace</div>
      </div>
      <div className="bg-[var(--background)] border border-[var(--border)] rounded-[28px] shadow-[0_24px_70px_rgba(15,23,42,0.12)] px-6 py-7 sm:px-9 sm:py-9">
        {renderStep()}
      </div>
    </div>
  );
}

