import { describe, expect, it } from "vitest";
import { eligibleStaff, filterTasks } from "./board";
import type { StaffMember, Task } from "./models";

const task = (id: string, assigneeId: string | null): Task => ({
  id,
  kind: "review",
  status: "todo",
  priority: 1,
  title: id,
  notes: "",
  dueAt: null,
  effortMinutes: null,
  pullRequestId: null,
  businessId: null,
  businessName: null,
  accountId: "acc-1",
  accountName: null,
  riskTier: null,
  assigneeId,
  assigneeName: null,
  createdAt: "2026-12-04T00:00:00Z",
});
const tasks = [task("a", "me"), task("b", "nomsa"), task("c", null)];

describe("filterTasks", () => {
  it("shows everyone's, mine, unassigned or one person's", () => {
    expect(filterTasks(tasks, "all", "me").map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(filterTasks(tasks, "mine", "me").map((t) => t.id)).toEqual(["a"]);
    expect(filterTasks(tasks, "unassigned", "me").map((t) => t.id)).toEqual(["c"]);
    expect(filterTasks(tasks, "nomsa", "me").map((t) => t.id)).toEqual(["b"]);
  });
});

describe("eligibleStaff", () => {
  const staff: StaffMember[] = [
    { profileId: "lead", name: "Lead", email: "", role: "lead", accountIds: [] },
    { profileId: "on", name: "On", email: "", role: "reviewer", accountIds: ["acc-1"] },
    { profileId: "off", name: "Off", email: "", role: "reviewer", accountIds: ["acc-2"] },
  ];
  it("offers leads and the customer's reviewers", () => {
    expect(eligibleStaff(staff, "acc-1").map((m) => m.profileId)).toEqual(["lead", "on"]);
  });
  it("offers anyone for a task without a customer", () => {
    expect(eligibleStaff(staff, null)).toHaveLength(3);
  });
});
