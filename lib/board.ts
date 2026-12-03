import type { BoardFilter, StaffMember, Task } from "@/lib/models";

/** The tasks a board filter shows: everyone's, mine, the unassigned ones, or one staff member's. */
export function filterTasks(tasks: Task[], who: BoardFilter, meId: string): Task[] {
  if (who === "all") return tasks;
  if (who === "unassigned") return tasks.filter((t) => !t.assigneeId);
  const id = who === "mine" ? meId : who;
  return tasks.filter((t) => t.assigneeId === id);
}

/** Staff who can take a task: leads, and anyone assigned to its customer (anyone, for tasks without a customer). */
export function eligibleStaff(staff: StaffMember[], accountId: string | null): StaffMember[] {
  return staff.filter((m) => m.role === "lead" || accountId === null || m.accountIds.includes(accountId));
}
