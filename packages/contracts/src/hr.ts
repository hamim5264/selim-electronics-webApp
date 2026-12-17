import { z } from "zod";
import { SALARY_METHODS, type Attendance, type HrSettings, type LeaveRequest, type PayProfile, type PayrollRun, type SalaryAdvance } from "@devengine/core/hr";
import { DhakaDate, Id, Paisa } from "./common.ts";
import { Amount, optText } from "./khata.ts";

/** Attendance, leave, salaries, advances and payroll (H7). The rules are in @devengine/core/hr. */
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");
export const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "YYYY-MM");
const opt = <T extends z.ZodType>(s: T) => s.nullish().transform((v) => (v as z.infer<T> | null) ?? undefined);

export const HrSettingsInput = z.object({ hr: z.object({
  weeklyOff: z.array(z.number().int().min(0).max(6)).max(3), shiftStart: Time, shiftEnd: Time, graceMin: z.number().int().min(0).max(120), mealPerDay: Paisa.min(0).max(10_000_000),
  overtime: z.object({ enabled: z.boolean(), multiplier: z.number().min(1).max(3) }), deductAbsence: z.boolean(), lateDaysPerDeduction: z.number().int().min(0).max(31),
  holidays: z.array(z.object({ date: DhakaDate, name: z.string().trim().min(1).max(80) })).max(100),
  leaveTypes: z.array(z.object({ id: z.string().min(1).max(60), name: z.string().trim().min(1).max(60), nameBn: z.string().trim().max(60), daysPerYear: z.number().int().min(0).max(60), paid: z.boolean() })).max(20),
}) });

export const HrQuery = z.object({ month: Month.optional() });
export type HrQuery = z.infer<typeof HrQuery>;
/**
 * What the person may see: always their own days, leave and payslips; everyone's attendance and leave with `hr.view`;
 * salaries, advances and payroll with `hr.payroll.manage`.
 */
export type HrView = {
  settings: HrSettings; /** the first day attendance was kept */ since: string | null; /** the day each person was added */ joined: Record<string, string>;
  people: { id: string; userId: string; name: string; avatar: string | null; roleId: string; /** doesn't work here any more, but has days or an advance on record */ left: boolean }[];
  month: string; /** of that month and today */ attendance: Attendance[]; /** of that year */ leaves: LeaveRequest[];
  profiles: PayProfile[]; advances: SalaryAdvance[]; payroll: PayrollRun[]; /** this month can't be changed any more: its payroll is final */ locked: boolean;
};

export const ClockInput = z.object({ memberId: Id, pin: z.string().regex(/^\d{4,6}$/, "4 to 6 digits") });
export type ClockInput = z.infer<typeof ClockInput>;
export type ClockDone = { action: "in" | "out"; record: Attendance; name: string };
export const AttendanceInput = z.object({ memberId: Id, date: DhakaDate, status: z.enum(["present", "late", "half_day", "absent", "clear"]), in: opt(Time), out: opt(Time), note: optText(200) });
export type AttendanceInput = z.infer<typeof AttendanceInput>;

/** Without `memberId` it is for the person asking. Leave entered for somebody else is approved right away. */
export const LeaveInput = z.object({ memberId: opt(Id), typeId: z.string().min(1).max(60), from: DhakaDate, to: DhakaDate, reason: z.string().trim().min(1).max(300) });
export type LeaveInput = z.infer<typeof LeaveInput>;
export const LeaveDecision = z.object({ decision: z.enum(["approved", "rejected", "cancelled"]), note: z.string().trim().max(300).default("") });
export type LeaveDecision = z.infer<typeof LeaveDecision>;

const SalaryMethodInput = z.enum(SALARY_METHODS);
export const PayProfileInput = z.object({
  designation: optText(80), joinDate: opt(DhakaDate), baseSalary: Paisa.min(0).max(10_000_000_000), mealEligible: z.boolean(), payMethod: SalaryMethodInput, payAccount: optText(60),
  allowances: z.array(z.object({ id: z.string().min(1).max(60), name: z.string().trim().min(1).max(60), amount: Amount, per: z.enum(["month", "day_worked"]) })).max(20),
});
export type PayProfileInput = z.infer<typeof PayProfileInput>;
/** `sessionId`: the cash came out of this open drawer. */
const PaidFrom = { branchId: Id, method: SalaryMethodInput, sessionId: opt(Id) };
export const AdvanceInput = z.object({ memberId: Id, amount: Amount, perMonth: Amount, note: optText(200), ...PaidFrom });
export type AdvanceInput = z.infer<typeof AdvanceInput>;

export const PayrollCreate = z.object({ month: Month });
export type PayrollCreate = z.infer<typeof PayrollCreate>;
export const PayrollAdjust = z.object({ memberId: Id, /** + bonus, − deduction */ adjustment: Paisa.min(-10_000_000_000).max(10_000_000_000), note: z.string().trim().max(120).default("") });
export type PayrollAdjust = z.infer<typeof PayrollAdjust>;
export const PayrollPay = z.object(PaidFrom);
export type PayrollPay = z.infer<typeof PayrollPay>;
