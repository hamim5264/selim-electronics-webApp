import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { FilterBar, FilterChip, KpiRow, PageHeader, Pagination, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type EmployeeRole = "Owner" | "Manager" | "Cashier" | "Inventory Staff" | "Delivery Staff";
export type EmployeeStatus = "active" | "inactive";

export interface Employee {
  id: number; employeeId: string; name: string; phone: string; email?: string;
  role: EmployeeRole; status: EmployeeStatus; lastActive: string; notes?: string;
}

export const empStatusMap: Record<EmployeeStatus, { v: BadgeVariant; l: string }> = {
  active: { v: "success", l: "Active" }, inactive: { v: "muted", l: "Inactive" },
};
export const empRoleMap: Record<EmployeeRole, BadgeVariant> = {
  Owner: "default", Manager: "info", Cashier: "default", "Inventory Staff": "default", "Delivery Staff": "default",
};

export const allEmployees: Employee[] = [
  { id: 1, employeeId: "EMP-00001", name: "MD. SELIM", phone: "01712 000001", email: "selim@selimelectronics.com", role: "Owner", status: "active", lastActive: "Today" },
  { id: 2, employeeId: "EMP-00012", name: "Mahbub Rahman", phone: "01712 345678", email: "mahbub@email.com", role: "Cashier", status: "active", lastActive: "Today" },
  { id: 3, employeeId: "EMP-00013", name: "Rahim Ahmed", phone: "01812 456789", email: "", role: "Delivery Staff", status: "active", lastActive: "Today" },
  { id: 4, employeeId: "EMP-00014", name: "Karim Hasan", phone: "01912 567890", email: "", role: "Inventory Staff", status: "inactive", lastActive: "28 Aug 2026", notes: "On leave until Oct 2026." },
  { id: 5, employeeId: "EMP-00011", name: "Nasrin Akter", phone: "01611 678901", email: "nasrin@email.com", role: "Manager", status: "active", lastActive: "3 Sep 2026" },
  { id: 6, employeeId: "EMP-00015", name: "Jamal Uddin", phone: "01511 789012", email: "", role: "Delivery Staff", status: "active", lastActive: "Today" },
];

export const recentActivity = [
  { action: "Created Sale SE-20483", time: "4 Sep · 2:14 PM" },
  { action: "Updated Customer CUS-002841", time: "4 Sep · 1:48 PM" },
  { action: "Recorded payment PAY-C-0081", time: "4 Sep · 1:30 PM" },
  { action: "Applied discount on SE-20480", time: "3 Sep · 4:22 PM" },
];

// Permission matrix data
export type PermLevel = "full" | "view" | "none";
export const permMatrix: { module: string; Owner: PermLevel; Manager: PermLevel; Cashier: PermLevel; "Inventory Staff": PermLevel; "Delivery Staff": PermLevel }[] = [
  { module: "Dashboard", Owner: "full", Manager: "full", Cashier: "view", "Inventory Staff": "view", "Delivery Staff": "view" },
  { module: "POS", Owner: "full", Manager: "full", Cashier: "full", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Products", Owner: "full", Manager: "full", Cashier: "view", "Inventory Staff": "full", "Delivery Staff": "none" },
  { module: "Inventory", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "full", "Delivery Staff": "none" },
  { module: "Purchases", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "full", "Delivery Staff": "none" },
  { module: "Suppliers", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "view", "Delivery Staff": "none" },
  { module: "Sales", Owner: "full", Manager: "full", Cashier: "full", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Customers", Owner: "full", Manager: "full", Cashier: "full", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Customer Dues", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Orders", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "view" },
  { module: "Delivery", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "full" },
  { module: "Expenses", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Finance", Owner: "full", Manager: "view", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Reports", Owner: "full", Manager: "full", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Employees", Owner: "full", Manager: "none", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "none" },
  { module: "Notifications", Owner: "full", Manager: "full", Cashier: "view", "Inventory Staff": "view", "Delivery Staff": "view" },
  { module: "Settings", Owner: "full", Manager: "none", Cashier: "none", "Inventory Staff": "none", "Delivery Staff": "none" },
];

export const permCell = (level: PermLevel) => {
  if (level === "full") return <span className="inline-flex items-center justify-center h-6 w-6 rounded-md bg-[var(--foreground)]"><Icon d={icons.check} size={10} stroke={2.5} /></span>;
  if (level === "view") return <span className="inline-flex items-center justify-center h-6 w-6 rounded-md border border-[var(--border)]"><Icon d={icons.eye} size={10} /></span>;
  return <span className="inline-flex items-center justify-center h-6 w-6 rounded-md text-[var(--border)]"><Icon d={icons.x} size={10} /></span>;
};

export type EmpView = "list" | "detail" | "form" | "roles";

export function EmployeesPage({ onNavigate: _ }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<EmpView>("list");
  const [selected, setSelected] = useState<Employee | null>(null);
  const [formMode, setFormMode] = useState<"add" | "edit">("add");
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [roleChangeOpen, setRoleChangeOpen] = useState(false);
  const [pendingRole, setPendingRole] = useState<EmployeeRole>("Manager");
  const [searchQ, setSearchQ] = useState("");
  const [filterRole, setFilterRole] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [form, setForm] = useState({ name: "", phone: "", email: "", role: "Cashier" as EmployeeRole, status: "active" as EmployeeStatus, notes: "" });

  const ff = (f: string) => (v: string) => setForm(p => ({ ...p, [f]: v }));

  const filtered = allEmployees.filter(e => {
    const q = searchQ.toLowerCase();
    const mQ = !q || e.name.toLowerCase().includes(q) || e.phone.includes(q) || e.employeeId.toLowerCase().includes(q);
    const mR = filterRole === "All" || e.role === filterRole;
    const mS = filterStatus === "All" || e.status === filterStatus.toLowerCase();
    return mQ && mR && mS;
  });

  const openAdd = () => { setFormMode("add"); setForm({ name: "", phone: "", email: "", role: "Cashier", status: "active", notes: "" }); setView("form"); };
  const openEdit = (e: Employee) => { setFormMode("edit"); setSelected(e); setForm({ name: e.name, phone: e.phone, email: e.email || "", role: e.role, status: e.status, notes: e.notes || "" }); setView("form"); };

  // Roles & Permissions view
  if (view === "roles") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Employees</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">Roles & Permissions</span>
        </div>
        {/* Role cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
          {(["Owner","Manager","Cashier","Inventory Staff","Delivery Staff"] as EmployeeRole[]).map(role => {
            const count = allEmployees.filter(e => e.role === role).length;
            const fullCount = permMatrix.filter(m => m[role] === "full").length;
            return (
              <div key={role} className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[12px] font-semibold text-[var(--foreground)] mb-1">{role}</div>
                <div className="text-[11px] text-[var(--muted-foreground)] mb-3">{count} employee{count !== 1 ? "s" : ""}</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">{fullCount} full access modules</div>
              </div>
            );
          })}
        </div>
        {/* Permission matrix */}
        <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border)]">
            <div className="text-[13px] font-semibold text-[var(--foreground)]">Permission matrix</div>
            <div className="flex items-center gap-4 mt-2 text-[11px] text-[var(--muted-foreground)]">
              <span className="flex items-center gap-1.5"><span className="inline-flex h-4 w-4 rounded bg-[var(--foreground)] items-center justify-center"><Icon d={icons.check} size={8} stroke={2.5} /></span> Full access</span>
              <span className="flex items-center gap-1.5"><span className="inline-flex h-4 w-4 rounded border border-[var(--border)] items-center justify-center"><Icon d={icons.eye} size={8} /></span> View only</span>
              <span className="flex items-center gap-1.5"><span className="inline-flex h-4 w-4 rounded items-center justify-center text-[var(--border)]"><Icon d={icons.x} size={8} /></span> No access</span>
            </div>
          </div>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] w-36">Module</th>
                {(["Owner","Manager","Cashier","Inventory Staff","Delivery Staff"] as EmployeeRole[]).map(r => (
                  <th key={r} className="px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">{r}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {permMatrix.map((row, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                  <td className="px-4 py-2.5 text-[var(--foreground)] font-medium text-[12px]">{row.module}</td>
                  {(["Owner","Manager","Cashier","Inventory Staff","Delivery Staff"] as EmployeeRole[]).map(r => (
                    <td key={r} className="px-4 py-2.5 text-center">{permCell(row[r])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 border border-[var(--border)] rounded-xl bg-[var(--secondary)] px-5 py-4 text-[12px] text-[var(--muted-foreground)]">
          Permissions are enforced by the backend. Hiding navigation items alone is not a security boundary. This matrix represents the intended access model.
        </div>
      </div>
    </div>
  );

  // Add/Edit form
  if (view === "form") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[700px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView(selected ? "detail" : "list")}>{selected ? "Employee" : "Employees"}</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{formMode === "add" ? "Add Employee" : "Edit Employee"}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Employee information</div>
              <Input label="Full Name" value={form.name} onChange={e => ff("name")(e.target.value)} placeholder="Employee full name" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Phone" value={form.phone} onChange={e => ff("phone")(e.target.value)} placeholder="01712 345678" />
                <Input label="Email" type="email" value={form.email} onChange={e => ff("email")(e.target.value)} placeholder="Optional" />
              </div>
              <SelectField label="Role" value={form.role} onChange={v => ff("role")(v)} options={(["Owner","Manager","Cashier","Inventory Staff","Delivery Staff"] as EmployeeRole[]).map(r => ({ value: r, label: r }))} />
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Notes</div>
              <textarea value={form.notes} onChange={e => ff("notes")(e.target.value)} rows={2} placeholder="Internal notes…" className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Account status</div>
              <SelectField value={form.status} onChange={v => ff("status")(v)} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
            </div>
            {formMode === "add" && <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] p-4 text-[12px] text-[var(--muted-foreground)]">Employee ID will be generated automatically. Login credentials will be set up separately.</div>}
            <div className="space-y-2">
              <Btn variant="primary" className="w-full" onClick={() => setView("list")} iconLeft={<Icon d={icons.check} size={14} />}>{formMode === "add" ? "Add Employee" : "Save Changes"}</Btn>
              <Btn variant="secondary" className="w-full" onClick={() => setView(selected ? "detail" : "list")}>Cancel</Btn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Detail view
  if (view === "detail" && selected) return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[900px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Employees</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{selected.name}</span>
          <Badge variant={empStatusMap[selected.status].v} dot>{empStatusMap[selected.status].l}</Badge>
          <Badge variant={empRoleMap[selected.role]}>{selected.role}</Badge>
          <div className="flex-1" />
          <Btn variant="secondary" size="sm" onClick={() => openEdit(selected)}>Edit</Btn>
          {selected.status === "active" && <Btn variant="ghost" size="sm" onClick={() => setDeactivateOpen(true)}>Deactivate</Btn>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            {/* Info */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Employee information</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-[13px]">
                {[{ l: "Employee ID", v: selected.employeeId, mono: true }, { l: "Full Name", v: selected.name }, { l: "Phone", v: selected.phone, mono: true }, { l: "Email", v: selected.email || "—" }, { l: "Role", v: selected.role }, { l: "Last Active", v: selected.lastActive }].map(f => (
                  <div key={f.l}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.l}</div><div className={`font-medium text-[var(--foreground)] ${f.mono ? "font-mono text-[12px]" : ""}`}>{f.v}</div></div>
                ))}
              </div>
              {selected.notes && <div className="mt-4 pt-4 border-t border-[var(--border)]"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">Notes</div><p className="text-[13px] text-[var(--muted-foreground)]">{selected.notes}</p></div>}
            </div>
            {/* Recent activity */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Recent activity</div></div>
              <div className="divide-y divide-[var(--border)]">
                {recentActivity.map((a, i) => (
                  <div key={i} className="px-5 py-3 flex items-center justify-between">
                    <span className="text-[13px] text-[var(--foreground)]">{a.action}</span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">{a.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {/* Right */}
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Role permissions</div>
              <div className="text-[13px] font-semibold text-[var(--foreground)] mb-2">{selected.role}</div>
              <div className="space-y-1.5 text-[12px]">
                {permMatrix.filter(m => m[selected.role] !== "none").map(m => (
                  <div key={m.module} className="flex items-center justify-between">
                    <span className="text-[var(--muted-foreground)]">{m.module}</span>
                    <span className="text-[var(--foreground)] font-medium">{m[selected.role] === "full" ? "Full" : "View"}</span>
                  </div>
                ))}
              </div>
              <button className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] mt-3 transition-colors" onClick={() => setView("roles")}>View permission matrix →</button>
            </div>
            <Btn variant="secondary" size="sm" className="w-full" onClick={() => { setPendingRole(selected.role === "Cashier" ? "Manager" : "Cashier"); setRoleChangeOpen(true); }}>Change Role</Btn>
          </div>
        </div>
      </div>
      {/* Modals */}
      <Modal open={deactivateOpen} onClose={() => setDeactivateOpen(false)} title="Deactivate employee?" size="sm">
        <p className="text-[13px] text-[var(--muted-foreground)] mb-5">The employee will lose access to the system. Historical activity will remain available.</p>
        <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setDeactivateOpen(false)}>Cancel</Btn><Btn variant="destructive" onClick={() => { setDeactivateOpen(false); setView("list"); }}>Deactivate</Btn></div>
      </Modal>
      <Modal open={roleChangeOpen} onClose={() => setRoleChangeOpen(false)} title="Change role?" size="sm">
        <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4">
          <div className="text-[13px] font-medium text-[var(--foreground)] mb-2">{selected.name}</div>
          <div className="flex items-center gap-3 text-[12px]"><span className="text-[var(--muted-foreground)]">Current: <strong className="text-[var(--foreground)]">{selected.role}</strong></span><Icon d={icons.arrowRight} size={12} /><span className="text-[var(--muted-foreground)]">New: <strong className="text-[var(--foreground)]">{pendingRole}</strong></span></div>
        </div>
        <p className="text-[12px] text-[var(--muted-foreground)] mb-5">Changing this role will update the employee's system access.</p>
        <SelectField label="New role" value={pendingRole} onChange={v => setPendingRole(v as EmployeeRole)} options={(["Owner","Manager","Cashier","Inventory Staff","Delivery Staff"] as EmployeeRole[]).filter(r => r !== selected.role).map(r => ({ value: r, label: r }))} />
        <div className="flex gap-2 justify-end mt-4"><Btn variant="secondary" onClick={() => setRoleChangeOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => setRoleChangeOpen(false)}>Update Role</Btn></div>
      </Modal>
    </div>
  );

  // List view
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1200px] mx-auto space-y-5">
        <PageHeader title="Employees" subtitle="Manage staff access and system permissions." actions={<><Btn variant="secondary" size="sm" onClick={() => setView("roles")}>Roles & Permissions</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Employee</Btn></>} />
        <KpiRow cards={[{ label: "Total Employees", value: "12" }, { label: "Active", value: "10" }, { label: "Inactive", value: "2" }, { label: "Roles", value: "5" }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by name, phone or employee ID…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Active","Inactive"].map(f => <FilterChip key={f} label={f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />)}
          </div>
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            <span className="px-2 text-[11px] text-[var(--muted-foreground)]">Role:</span>
            {["All","Owner","Manager","Cashier","Inventory Staff","Delivery Staff"].map(f => <FilterChip key={f} label={f} active={filterRole === f} onClick={() => setFilterRole(f)} />)}
          </div>
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> employees</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.employees} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No employees found</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Add an employee to start managing system access.</div>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Employee</Btn>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Employee" }, { label: "Employee ID" }, { label: "Role" }, { label: "Phone" }, { label: "Status" }, { label: "Last Active" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} employees</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(e => (
              <tr key={e.id} onClick={() => { setSelected(e); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[10px] font-bold text-[var(--muted-foreground)] shrink-0">{e.name.slice(0,2).toUpperCase()}</div><div className="font-semibold text-[var(--foreground)]">{e.name}</div></div>
                </td>
                <td className="px-4 py-3 font-mono text-[12px] text-[var(--muted-foreground)]">{e.employeeId}</td>
                <td className="px-4 py-3"><Badge variant={empRoleMap[e.role]}>{e.role}</Badge></td>
                <td className="px-4 py-3 font-mono text-[12px] text-[var(--muted-foreground)]">{e.phone}</td>
                <td className="px-4 py-3"><Badge variant={empStatusMap[e.status].v} dot>{empStatusMap[e.status].l}</Badge></td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{e.lastActive}</td>
                <td className="px-4 py-3" onClick={ev => ev.stopPropagation()}><button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.moreVertical} size={15} /></button></td>
              </tr>
            ))}
          </TableWrap>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 20 — NOTIFICATIONS & ACTIVITY/AUDIT
// ══════════════════════════════════════════════════════════════════════════════

