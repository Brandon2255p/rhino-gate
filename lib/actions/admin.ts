"use server";

import { serverBackend, UserFacingError } from "@/lib/backend/server";
import type { LineComment, Plan, ReviewDecision, StaffRole, TaskKind, TaskStatus } from "@/lib/models";
import { attempt } from "./result";

// Staff actions. The database checks every one (staff, the customer assigned to you, leads); these checks only give a
// clearer message.
async function staff() {
  const me = await serverBackend.me();
  if (!me?.isAdmin) throw new UserFacingError("Only Rhino Gate staff can do that");
}

async function lead() {
  const me = await serverBackend.me();
  if (me?.staffRole !== "lead") throw new UserFacingError("Only a Rhino Gate lead can do that");
}

export async function decide(
  pullId: string,
  decision: ReviewDecision,
  body: string,
  minutes: number | null,
  lineComments: LineComment[] = [],
) {
  return attempt(async () => {
    await staff();
    const comments = lineComments.map((c) => ({ ...c, body: c.body.trim() })).filter((c) => c.body);
    if (decision === "request_changes" && !body.trim() && comments.length === 0) {
      throw new UserFacingError("Say what needs to change");
    }
    await serverBackend.decide(pullId, decision, body.trim(), minutes, comments);
  });
}

/** Any file in the repository at the analysed commit, for context. Pending until the worker has fetched it. */
export async function openFile(pullId: string, path: string) {
  return attempt(async () => {
    await staff();
    return serverBackend.openFile(pullId, path);
  });
}

export async function setTaskStatus(taskId: string, status: TaskStatus) {
  return attempt(async () => {
    await staff();
    await serverBackend.setTaskStatus(taskId, status);
  });
}

export async function addTask(
  title: string,
  kind: TaskKind,
  businessId: string | null,
  dueAt: string | null,
  notes: string,
  assigneeId: string | null = null,
) {
  return attempt(async () => {
    await staff();
    if (!title.trim()) throw new UserFacingError("Give the task a title");
    await serverBackend.addTask(title.trim(), kind, businessId, dueAt, notes, assigneeId);
  });
}

/** Leads hand a task to someone (null: unassigned); reviewers take one for themselves. */
export async function assignTask(taskId: string, profileId: string | null) {
  return attempt(async () => {
    await staff();
    await serverBackend.assignTask(taskId, profileId);
  });
}

export async function setPlan(businessId: string, plan: Plan) {
  return attempt(async () => {
    await lead();
    await serverBackend.setPlan(businessId, plan);
  });
}

export async function dismissFinding(findingId: string) {
  return attempt(async () => {
    await staff();
    await serverBackend.dismissFinding(findingId);
  });
}

// leads: managing staff

export async function addStaff(email: string, role: StaffRole) {
  return attempt(async () => {
    await lead();
    if (!email.trim()) throw new UserFacingError("Enter their email address");
    return serverBackend.addStaff(email.trim(), role);
  });
}

export async function revokeStaffInvite(inviteId: string) {
  return attempt(async () => {
    await lead();
    await serverBackend.revokeStaffInvite(inviteId);
  });
}

export async function setStaffRole(profileId: string, role: StaffRole) {
  return attempt(async () => {
    await lead();
    await serverBackend.setStaffRole(profileId, role);
  });
}

export async function removeStaff(profileId: string) {
  return attempt(async () => {
    await lead();
    await serverBackend.removeStaff(profileId);
  });
}

export async function assignCustomer(profileId: string, accountId: string) {
  return attempt(async () => {
    await lead();
    await serverBackend.assignCustomer(profileId, accountId);
  });
}

export async function unassignCustomer(profileId: string, accountId: string) {
  return attempt(async () => {
    await lead();
    await serverBackend.unassignCustomer(profileId, accountId);
  });
}
