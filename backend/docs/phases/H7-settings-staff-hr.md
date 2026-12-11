# H7 · Settings, staff and HR, notifications

**Status:** ☐ not started · **Depends on:** H1 (and H4 for salary expenses) · **Unblocks:** H10

**Goal:** all shop settings, staff and roles, the HR module (attendance, leave, payroll, advances, payslips), the notification centre with live updates, and real SMS through the chosen aggregator.

**Read first:** phase G §6 and §11 (staff management rules); design §10 (jobs), §11.5 (SMS, email, push). Prototype: `src/data/shop/{config,team,hr,notifications}.ts`, `src/merchant/{settings,staff,notifications,me}/*`, `phaseG.test.ts`, `hr.test.ts`.

---

## Tables

`tenant_settings` (created in H1; all 14 sections now editable through the API with `version` locking), `printer_profiles`, `roles` (custom roles), `invitations`, `notifications`, `sms_messages`, `sms_credit_ledger` (**ledger**), `push_tokens`, and HR: `hr_settings` (shifts, grace, weekly off days, holidays, leave types, late rule N), `staff_pay` (basic salary, allowances, meal allowance, overtime eligibility), `attendance_days` (one row per member per day), `attendance_corrections` (audited), `leave_requests`, `salary_advances`, `advance_repayments` (**ledger**), `payroll_runs` (draft → finalised → paid), `payroll_lines`.

## Endpoints (main ones)

- `/t/:slug/settings/:section` (GET, PUT with `If-Match`) · `/printers` · `/branches`, `/registers` (full management)
- `/t/:slug/staff` (members, invite, role, branch scope, PIN reset, deactivate) · `/roles` (custom roles, permission keys) · `POST /invitations/:token/accept`
- `/t/:slug/notifications` (list, mark read) · `GET /t/:slug/events` (SSE: `notice.created`, plus H5's order events)
- `/t/:slug/hr/attendance` (sheet by month; `POST /clock-in`, `/clock-out` with PIN; corrections) · `/hr/leave` (request, approve, reject, cancel) · `/hr/advances` · `/hr/payroll` (create draft, recalculate, adjust, finalise, pay) · `/hr/payslips/:id`
- Self service: `/me/attendance`, `/me/leave`, `/me/payslips` (any member, own data only)
- `/t/:slug/sms` (history, credits, buy credits later in H8)

## Tasks

- [ ] Schema + migration; RLS; ledgers append-only.
- [ ] Settings: per-section Zod schemas in contracts; defaults; changes audited.
- [ ] Staff: member limit (`limit.staff`), invitations by phone (SMS) or email, role changes audited, custom roles constrained to the plan's features.
- [ ] HR rules from `@devengine/core` (`dayState`, `computeLine`, `leaveBalance`): late, half day, absent; leave counts work days only, refuses overlaps and over-quota; payroll as in phase G §11.2. Paying a run writes "Salaries" expenses (H4) and advance repayments in one transaction.
- [ ] Permissions `hr.view`, `hr.attendance.manage`, `hr.leave.approve`, `hr.payroll.manage`; features gated per plan (attendance vs leave/payroll add-on).
- [ ] Jobs: `notify.scan` (every 15 min: low stock, overdue khata, cash variance, leave requests, plan usage; each alert once), `hr.attendance.close` (nightly: absences, lock past days), `sms.send` (debit credits first, refund on failure, quiet hours).
- [ ] SMS aggregator adapter (owner picks the provider, PLAN §8); delivery reports through webhooks.
- [ ] Email adapter (Resend or SES) for invitations and password reset; FCM adapter for later push.
- [ ] Web: settings, staff, HR, notifications and "My attendance & pay" in API mode.

## Tests

- Fixtures from `hr.test.ts` (payroll lines, late rule, unpaid leave, overtime, advances never below zero) and `phaseG.test.ts` (settings, roles, notifications, printers).
- A cashier can't read payroll; a member sees only their own payslips.
- SMS: insufficient credits → not sent and nothing debited; provider failure → credits refunded.

## Exit criteria

- [ ] Payroll results equal the `hr.test.ts` fixtures.
- [ ] Notifications arrive live in two browsers.
- [ ] A real SMS reaches a test number through the chosen aggregator.
- [ ] All settings, staff and HR screens work in API mode at the four widths, English and Bangla.

## Notes
