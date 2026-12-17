# H7 · Settings, staff and HR, notifications

**Status:** ◐ built and tested locally (16 Dec 2026); a real SMS needs the owner's provider account · **Depends on:** H1 (and H4 for salary expenses) · **Unblocks:** H10

**Goal:** all shop settings, staff and roles, the HR module (attendance, leave, payroll, advances, payslips), the notification centre with live updates, and real SMS through the chosen aggregator.

**Read first:** phase G §6 and §11 (staff management rules); design §10 (jobs), §11.5 (SMS, email, push). Prototype: `src/data/shop/{config,team,hr,notifications}.ts`, `src/merchant/{settings,staff,notifications,me}/*`, `phaseG.test.ts`, `hr.test.ts`.

---

## Tables

Migration `20261219090000_settings_staff_hr`: `roles` (a shop's own roles), `invitations` (token kept as a hash), `staff_pay`, `attendance_days`, `attendance_corrections` (**ledger**), `leave_requests`, `salary_advances`, `advance_repayments` (**ledger**), `payroll_runs`, `payroll_lines`, `notices`, `notice_reads` (each person reads for themselves), `sms_credit_ledger` (**ledger**), `push_tokens`. Branches got a kind (shop or warehouse), a district and "closed". SMS stay in H4's `messages`.

## Endpoints (main ones)

- `/t/:slug/settings/:section` (GET, PUT with `If-Match`): now also notifications, SMS, printers, labels, barcode and scale, work rules · `/t/:slug/branches` (add, edit, `archive`, `restore`)
- `/t/:slug/staff` (list, change, `activity`, `deactivate`, `reactivate`) · `/staff/invitations` (send, `resend`, `revoke`) · `/roles`
- Public: `/invitations/:token` (look, `otp`, `accept`, `join`)
- `/t/:slug/hr?month=` (one answer for the HR screens and for My work, filtered by what the person may see) · `hr/attendance`, `hr/clock` (PIN), `me/clock` · `hr/leave`, `hr/leave/:id/decide` · `hr/pay/:memberId` · `hr/advances`, `…/cancel` · `hr/payroll` (create, `recalculate`, `adjust`, `finalise`, `pay`, delete a draft)
- `/t/:slug/notices`, `notices/read`, `push-tokens` · `/t/:slug/sms` (figures of the month) · live: `GET /t/:slug/live` (`notice.created`, `hr.changed`)

## Tasks

- [x] Schema + migration; RLS; ledgers append-only.
- [x] Settings: per-section Zod schemas in contracts; defaults; changes audited.
- [x] Staff: member limit (`limit.staff`), invitations by phone (SMS) or email, role changes audited, custom roles constrained to the plan's features.
- [x] HR rules from `@devengine/core` (`dayState`, `computeLine`, `leaveBalance`): late, half day, absent; leave counts work days only, refuses overlaps and over-quota; payroll as in phase G §11.2. Paying a run writes "Salaries" expenses (H4) and advance repayments in one transaction.
- [x] Permissions `hr.view`, `hr.attendance.manage`, `hr.leave.approve`, `hr.payroll.manage`; features gated per plan (attendance vs leave/payroll add-on).
- [x] Jobs: `notify.scan` (every 15 min: low stock, overdue khata, cash variance, leave requests, plan usage; each alert once), `hr.attendance.close` (nightly: absences, lock past days), `sms.send` (debit credits first, refund on failure, quiet hours).
- [x] SMS aggregator adapter (owner picks the provider, PLAN §8); delivery reports through webhooks.
- [x] Email adapter (Resend or SES) for invitations and password reset; FCM adapter for later push.
- [x] Web: settings, staff, HR, notifications and "My attendance & pay" in API mode.

## Tests

- Fixtures from `hr.test.ts` (payroll lines, late rule, unpaid leave, overtime, advances never below zero) and `phaseG.test.ts` (settings, roles, notifications, printers).
- A cashier can't read payroll; a member sees only their own payslips.
- SMS: insufficient credits → not sent and nothing debited; provider failure → credits refunded.

## Exit criteria

- [x] Payroll results equal the `hr.test.ts` fixtures.
- [x] Notifications arrive live in two browsers.
- [ ] A real SMS reaches a test number through the chosen aggregator.
- [x] All settings, staff and HR screens work in API mode at the four widths, English and Bangla.

## Notes

**How it was checked (16 Dec 2026):** 975 backend, 294 web and 55 core tests; worker started; RLS check green; no drift; dev database migrated. In Chrome with the owner, a manager, a cashier with a custom role, a new person, support, the Lite plan and the demo: invitation for a new and for an existing account, a used link, custom role, attendance, PIN clock at the counter, leave asked and answered in two browsers live, salaries, advances (also from the cash drawer), payroll from draft to paid, payslip, work rules, PIN reset, deactivate, every settings section, branches closed and opened again. Widths 390, 768, 1280, 1600; English and Bangla.

**Different from the plan, on purpose:**
- Work rules (shift, days off, holidays, leave types) and printers are sections of `tenant_settings`, not tables: one versioned row each, like every other setting.
- No nightly `hr.attendance.close`: an empty work day that has passed *is* an absence (`dayState` in core). A month is locked when its payroll is final, not by a job.
- A day counts as absent only from the later of two dates: the person's joining date, and the first day the shop used attendance.
- Finalising checks that the draft still equals the attendance and leave of now; if not, it has to be recalculated first.
- Nobody corrects their own attendance, decides on their own leave or changes their own role or salary. Except for the owner, nobody can hand out rights they don't have.
- Salary expenses carry the payroll's number, not the person's name: whoever sees expenses doesn't see who earns what.
- An advance given by mistake can be cancelled while nothing is paid back; its expense is voided too, unless that cash drawer is already closed.
- Delivery of SMS is asked for every 15 minutes (`sms.reports`), not told by webhook: it works the same for both providers and needs no public address.
- The invitation link is also shown to whoever invites, once: it works when no SMS arrives.
- A password code can go by email too, for accounts with an address.
- An open page reloads HR on `hr.changed`; the event carries only the member's id, and only they and who may see the team get it.

**SMS providers built in:** SSL Wireless (https://ismsplus.sslwireless.com/api-documentation) and Alpha SMS (https://www.alpha.net.bd/SMS/API). Set `SMS_PROVIDER` and its keys. Email: Resend. Push: FCM HTTP v1.

**Left for later:** buying SMS credits and a sender name of one's own (H8, with billing). Sending to the Flutter app is ready on the server; the app registers its token with `POST /push-tokens`.

**Can't be checked on this computer (needs the owner's accounts):** a real SMS, a real email, a push to a phone. All three were tested against a stand-in server.
