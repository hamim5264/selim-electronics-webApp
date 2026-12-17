// Every write of the staff, attendance, leave, payroll and notification screens, in one place: the prototype's
// transactions in this browser, or the API (connected mode, see ./connected.ts).
import { useMemo } from "react";
import type { ClockDone } from "@devengine/contracts/hr";
import type { ActivityPage, InviteDone, MemberView, RoleView } from "@devengine/contracts/staff";
import { ApiError } from "../../api/client";
import type { Tenant } from "../types";
import { actorName, runShop } from "./actions";
import { fail, type Ctx } from "./base";
import { markNoticesTx } from "./config";
import { loadHr, patchShop, refreshAfter, reloadContext, shopApi, shopConnected } from "./connected";
import {
  adjustLineTx, clockByPinTx, clockTx, createPayrollTx, decideLeaveTx, deletePayrollTx, finalizePayrollTx, giveAdvanceTx, payPayrollTx, refreshPayrollTx, requestLeaveTx, saveHrSettingsTx, saveProfileTx, setAttendanceTx, dayKey,
} from "./hr";
import { postOnce } from "./once";
import { mergeById, toMember } from "./serverViews";
import { shopStore, useShopTenant } from "./store";
import { acceptInviteTx, deleteRoleTx, inviteMemberTx, saveRoleTx, setMemberStatusTx, setPinTx, updateMemberTx, type InviteInput } from "./team";
import { saveSection } from "./tillActions";
import type { Attendance, HrSettings, PayProfile, PayrollRun, Role, ShopDb } from "./types";

export type Invited = { /** connected mode: shown this once */ link?: string; sms: InviteDone["sms"]; email: InviteDone["email"] };
export type Clocked = { action: "in" | "out"; record: Attendance; name: string };
export type DayInput = Parameters<typeof setAttendanceTx>[1];
export type LeaveInput = { /** left out: the person asking */ memberId?: string; typeId: string; from: string; to: string; reason: string };
/** `sessionId`: the cash comes out of this open drawer. */
export type PaidFrom = { branchId: string; method: PayProfile["payMethod"]; sessionId?: string };
export type RoleIn = Pick<Role, "name" | "nameBn" | "permissions" | "discountLimitPct">;

export interface StaffActions {
  invite(i: InviteInput, maxStaff: number): Promise<Invited>;
  resend(id: string): Promise<Invited>;
  /** The link stops working and the person leaves the list. Connected mode. */
  revoke(id: string): Promise<void>;
  /** Demo: stands in for the invitation page. */
  accept(id: string, pin: string): Promise<void>;
  update(id: string, p: { roleId: string; branchIds: string[] }): Promise<void>;
  setStatus(id: string, on: boolean, maxStaff: number): Promise<void>;
  /** Demo: sets a new PIN. Connected: the old one stops working and the person picks their own. */
  resetPin(id: string, pin: string): Promise<void>;
  saveRole(r: RoleIn, id?: string): Promise<string>;
  deleteRole(id: string): Promise<void>;

  clockMe(memberId: string): Promise<Clocked>;
  clockByPin(memberId: string, pin: string): Promise<Clocked>;
  setDay(d: DayInput): Promise<void>;
  addLeave(l: LeaveInput, own: boolean): Promise<void>;
  decideLeave(id: string, decision: "approved" | "rejected" | "cancelled", note: string, month: string): Promise<void>;
  savePay(p: PayProfile): Promise<void>;
  giveAdvance(a: { memberId: string; amount: number; perMonth: number; note?: string } & PaidFrom): Promise<void>;
  /** Connected mode. False: its expense stays, because the drawer it came from is already counted and closed. */
  cancelAdvance(id: string): Promise<boolean>;
  createPayroll(month: string): Promise<PayrollRun>;
  recalculate(r: PayrollRun): Promise<void>;
  adjust(r: PayrollRun, memberId: string, adjustment: number, note: string): Promise<void>;
  finalise(r: PayrollRun): Promise<void>;
  deletePayroll(r: PayrollRun): Promise<void>;
  pay(r: PayrollRun, from: PaidFrom): Promise<void>;
  /** `base`: the version the form was opened with. */
  saveRules(s: HrSettings, base: number): Promise<void>;

  markRead(ids: string[] | "all"): Promise<void>;
}

// ── in this browser (the prototype) ──────────────────────────────────────────────
function localActions(t: Tenant): StaffActions {
  const run = <T extends ShopDb | { db: ShopDb }>(fn: (d: ShopDb, ctx: Ctx) => T) => runShop(t, actorName(t), fn);
  return {
    async invite(i, maxStaff) { run((d, c) => inviteMemberTx(d, i, c, { maxStaff })); return { sms: "sent", email: "off" }; },
    async resend() { return { sms: "sent", email: "off" }; },
    async revoke() { fail("state", "Only with the server"); },
    async accept(id, pin) { run((d, c) => acceptInviteTx(d, id, pin, c)); },
    async update(id, p) { run((d, c) => updateMemberTx(d, id, p, c)); },
    async setStatus(id, on, maxStaff) { run((d, c) => setMemberStatusTx(d, id, on ? "active" : "deactivated", c, { maxStaff })); },
    async resetPin(id, pin) { run((d, c) => setPinTx(d, id, pin, c)); },
    async saveRole(r, id) { return run((d, c) => saveRoleTx(d, { id, ...r }, c)).id; },
    async deleteRole(id) { run((d, c) => deleteRoleTx(d, id, c)); },

    async clockMe(memberId) { const r = run((d, c) => clockTx(d, memberId, c)); return { ...r, name: actorName(t) }; },
    async clockByPin(_, pin) { const r = run((d, c) => clockByPinTx(d, pin, c)); return { ...r, name: r.member.name }; },
    async setDay(i) { run((d, c) => setAttendanceTx(d, i, c)); },
    async addLeave(l, own) {
      run((d, c) => {
        const x = requestLeaveTx(d, { ...l, memberId: l.memberId ?? "" }, c);
        // a manager adding leave approves it in the same step
        return own ? x : decideLeaveTx(x, x.hr.leaves[0].id, "approved", "", c);
      });
    },
    async decideLeave(id, decision, note) { run((d, c) => decideLeaveTx(d, id, decision, note, c)); },
    async savePay(p) { run((d, c) => saveProfileTx(d, p, c)); },
    async giveAdvance(a) { run((d, c) => giveAdvanceTx(d, a, c)); },
    async cancelAdvance() { return fail("state", "Only with the server"); },
    async createPayroll(month) { return run((d, c) => createPayrollTx(d, month, c)).run; },
    async recalculate(r) { run((d, c) => refreshPayrollTx(d, r.id, c)); },
    async adjust(r, memberId, n, note) { run((d, c) => adjustLineTx(d, r.id, memberId, n, note, c)); },
    async finalise(r) { run((d, c) => finalizePayrollTx(d, r.id, c)); },
    async deletePayroll(r) { run((d, c) => deletePayrollTx(d, r.id, c)); },
    async pay(r, from) { run((d, c) => payPayrollTx(d, r.id, from, c)); },
    async saveRules(s) { run((d, c) => saveHrSettingsTx(d, s, c)); },

    async markRead(ids) { run((d, c) => markNoticesTx(d, ids === "all" ? d.notices.filter(n => !n.readAt).map(n => n.id) : ids, c)); },
  };
}

// ── on the server ────────────────────────────────────────────────────────────────
function serverActions(t: Tenant): StaffActions {
  const post = <T>(path: string, body: unknown = {}) => shopApi<T>(t, "POST", path, body);
  const show = (v: MemberView) => patchShop(t, d => ({ members: d.members.some(m => m.id === v.id) ? mergeById(d.members, [toMember(v)]) : [...d.members, toMember(v)] }));
  const invited = ({ member, ...r }: InviteDone): Invited => { show(member); return r; };
  const thisMonth = () => dayKey(new Date()).slice(0, 7);
  /** After a save: it is on the server either way, so a failed reload isn't a failed save. */
  const hr = (...months: string[]) => Promise.all([...new Set(months)].map(m => loadHr(t, m).catch(() => undefined))).then(() => undefined);
  const showRun = (r: PayrollRun) => patchShop(t, d => ({ hr: { ...d.hr, payroll: mergeById(d.hr.payroll, [r]).sort((a, b) => b.month.localeCompare(a.month)) } }));
  const money = () => refreshAfter(t, ["sessions"]);
  /** The attendance changed since the payroll was worked out. */
  const orStale = async (r: PayrollRun, fn: () => Promise<PayrollRun>) => {
    try { showRun(await fn()); } catch (e) {
      if (e instanceof ApiError && e.code === "version_conflict") await hr(r.month);
      throw e;
    }
  };
  return {
    async invite(i) {
      const out = invited(await post<InviteDone>("/staff/invitations", i));
      reloadContext(); // the plan's staff count
      return out;
    },
    async resend(id) { return invited(await post<InviteDone>(`/staff/invitations/${id}/resend`)); },
    async revoke(id) {
      await post(`/staff/invitations/${id}/revoke`);
      patchShop(t, d => ({ members: d.members.filter(m => m.id !== id) }));
      reloadContext();
    },
    async accept() { fail("state", "The person joins from their link"); },
    async update(id, p) { show(await shopApi<MemberView>(t, "PUT", `/staff/${id}`, p)); },
    async setStatus(id, on) {
      show(await post<MemberView>(`/staff/${id}/${on ? "reactivate" : "deactivate"}`));
      reloadContext();
      void refreshAfter(t, ["hr"]);
    },
    async resetPin(id) {
      await post(`/members/${id}/pin/reset`);
      patchShop(t, d => ({ members: d.members.map(m => (m.id === id ? { ...m, hasPin: false } : m)) }));
    },
    async saveRole(r, id) {
      const v = id ? await shopApi<RoleView>(t, "PUT", `/roles/${id}`, r) : await post<RoleView>("/roles", r);
      patchShop(t, d => ({ roles: d.roles.some(x => x.id === v.id) ? d.roles.map(x => (x.id === v.id ? v : x)) : [...d.roles, v] }));
      return v.id;
    },
    async deleteRole(id) {
      await shopApi(t, "DELETE", `/roles/${id}`);
      patchShop(t, d => ({ roles: d.roles.filter(r => r.id !== id) }));
    },

    async clockMe() { const r = await post<ClockDone>("/me/clock"); await hr(thisMonth()); return r; },
    async clockByPin(memberId, pin) { const r = await post<ClockDone>("/hr/clock", { memberId, pin }); await hr(thisMonth()); return r; },
    async setDay({ note, ...d }) { await shopApi(t, "PUT", "/hr/attendance", { ...d, note: note?.trim() || undefined }); await hr(d.date.slice(0, 7)); },
    async addLeave({ memberId, ...l }, own) {
      await postOnce(t, "/hr/leave", own ? l : { ...l, memberId });
      await hr(thisMonth(), l.from.slice(0, 7));
    },
    async decideLeave(id, decision, note, month) { await post(`/hr/leave/${id}/decide`, { decision, note }); await hr(thisMonth(), month); },
    async savePay({ memberId, ...p }) {
      await shopApi(t, "PUT", `/hr/pay/${memberId}`, { ...p, designation: p.designation?.trim() || undefined, joinDate: p.joinDate || undefined, payAccount: p.payMethod === "cash" ? undefined : p.payAccount?.trim() || undefined });
      await hr(thisMonth());
    },
    async giveAdvance(a) { await postOnce(t, "/hr/advances", { ...a, note: a.note?.trim() || undefined }); await Promise.all([hr(thisMonth()), a.sessionId ? money() : undefined]); },
    async cancelAdvance(id) {
      const r = await postOnce<{ expenseVoided: boolean }>(t, `/hr/advances/${id}/cancel`, {});
      await Promise.all([hr(thisMonth()), money()]);
      return r.expenseVoided;
    },
    async createPayroll(month) { const r = await postOnce<PayrollRun>(t, "/hr/payroll", { month }); showRun(r); return r; },
    async recalculate(r) { showRun(await post<PayrollRun>(`/hr/payroll/${r.id}/recalculate`)); },
    async adjust(r, memberId, adjustment, note) { showRun(await post<PayrollRun>(`/hr/payroll/${r.id}/adjust`, { memberId, adjustment, note })); },
    async finalise(r) { await orStale(r, () => post<PayrollRun>(`/hr/payroll/${r.id}/finalise`)); await hr(r.month); },
    async deletePayroll(r) {
      await shopApi(t, "DELETE", `/hr/payroll/${r.id}`);
      patchShop(t, d => ({ hr: { ...d.hr, payroll: d.hr.payroll.filter(x => x.id !== r.id) } }));
    },
    async pay(r, from) {
      showRun(await postOnce<PayrollRun>(t, `/hr/payroll/${r.id}/pay`, from));
      await Promise.all([hr(thisMonth()), from.sessionId ? money() : undefined]);
    },
    async saveRules(s, base) {
      try { await saveSection(t, "hr", { hr: s }, base); } catch (e) {
        if (e instanceof ApiError && e.code === "version_conflict") void refreshAfter(t, ["settings", "hr"]);
        throw e;
      }
      await hr(thisMonth());
    },

    async markRead(ids) {
      // shows at once; the next load puts right what couldn't be saved
      const now = new Date().toISOString(), all = ids === "all", open = shopStore.get(t).notices.filter(n => !n.readAt && (all || ids.includes(n.id)));
      if (!open.length && !all) return;
      patchShop(t, d => ({
        notices: d.notices.map(n => (open.some(x => x.id === n.id) ? { ...n, readAt: now } : n)),
        noticePage: d.noticePage && { ...d.noticePage, unread: all ? 0 : Math.max(0, d.noticePage.unread - open.length) },
      }));
      try { await post("/notices/read", { ids }); } catch { void refreshAfter(t, ["notices"]); }
    },
  };
}

export function useStaffActions(): StaffActions {
  const t = useShopTenant();
  return useMemo(() => (shopConnected ? serverActions(t) : localActions(t)), [t]);
}

/** What a person did, from the shop's audit log (connected mode). */
export const memberActivity = (t: Tenant, id: string, cursor?: string | null) => shopApi<ActivityPage>(t, "GET", `/staff/${id}/activity?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
