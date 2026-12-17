import { emptyHr } from "@devengine/core/hr";
import type { HrView } from "@devengine/contracts/hr";
import type { NoticePage, NoticeView } from "@devengine/contracts/notices";
import { describe, expect, it } from "vitest";
import { hrMembers, hrName } from "./hr";
import { toHr, toNotices } from "./serverViews";

const now = new Date("2026-12-16T06:00:00Z");
const day = (id: string, memberId: string, date: string) => ({ id, memberId, date, status: "present" as const, in: null, out: null, by: "x" });
const view = (over: Partial<HrView>): HrView => ({
  settings: emptyHr().settings, since: "2026-11-01", joined: {}, people: [], month: "2026-12", attendance: [], leaves: [], profiles: [], advances: [], payroll: [], locked: false, ...over,
});
const person = (id: string, left = false) => ({ id, userId: `u_${id}`, name: id.toUpperCase(), avatar: null, roleId: "role_cashier", left });

describe("HR from the server", () => {
  const start = { hr: emptyHr(), hrServer: { people: [], months: {} } };
  const december = toHr(start, view({ people: [person("a")], attendance: [day("1", "a", "2026-12-15"), day("2", "a", "2026-12-16")] }), now);

  it("keeps every opened month and today, and replaces the one that came", () => {
    const november = toHr(december, view({ month: "2026-11", locked: true, people: [person("a"), person("b", true)], attendance: [day("3", "b", "2026-11-03"), day("2", "a", "2026-12-16")] }), now);
    expect(november.hr.attendance.map(a => a.id).sort()).toEqual(["1", "2", "3"]);
    expect(november.hrServer!.months["2026-11"].locked).toBe(true);
    const again = toHr(november, view({ people: [person("a")], attendance: [day("2", "a", "2026-12-16")] }), now);
    expect(again.hr.attendance.map(a => a.id).sort()).toEqual(["2", "3"]); // the 15th was cleared meanwhile
  });
  it("shows who left only on the months they worked", () => {
    const db = { members: [], ...toHr(december, view({ month: "2026-11", people: [person("a"), person("b", true)] }), now) };
    expect(hrMembers(db).map(m => m.id)).toEqual(["a"]);
    expect(hrMembers(db, "2026-12").map(m => m.id)).toEqual(["a"]);
    expect(hrMembers(db, "2026-11").map(m => m.id).sort()).toEqual(["a", "b"]);
    expect(hrName(db, "b")).toBe("B");
  });
});

describe("notifications from the server", () => {
  const n = (id: number): NoticeView => ({ id: String(id).padStart(3, "0"), key: `k${id}`, kind: "void", title: "", titleBn: "", body: "", bodyBn: "", link: "", at: new Date(1e12 + id * 1000).toISOString(), readAt: null });
  const page = (ids: number[], nextCursor: string | null, unread = 9): NoticePage => ({ items: ids.map(n), nextCursor, unread });
  const ids = (x: { notices: { id: string }[] }) => x.notices.map(y => Number(y.id));

  it("puts new ones on top, older pages below, and keeps the place to go on from", () => {
    let x = toNotices({ notices: [] }, page([5, 4], "c4"));
    x = toNotices(x, page([3, 2], "c2"), true);
    expect([ids(x), x.noticePage!.next]).toEqual([[5, 4, 3, 2], "c2"]);
    x = toNotices(x, page([6, 5], "c5", 3));
    expect([ids(x), x.noticePage]).toEqual([[6, 5, 4, 3, 2], { next: "c2", unread: 3 }]);
  });
  it("starts again when more arrived than one page holds", () => {
    const x = toNotices(toNotices({ notices: [] }, page([2, 1], null)), page([9, 8], "c8"));
    expect([ids(x), x.noticePage!.next]).toEqual([[9, 8], "c8"]);
  });
});
