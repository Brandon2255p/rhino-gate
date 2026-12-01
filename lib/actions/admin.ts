"use server";

import { serverBackend, UserFacingError } from "@/lib/backend/server";
import type { Plan, ReviewDecision, TaskKind, TaskStatus } from "@/lib/models";
import { attempt } from "./result";

// Staff actions. The database checks is_admin() on every one; these checks only give a clearer message.
async function staff() {
  const me = await serverBackend.me();
  if (!me?.isAdmin) throw new UserFacingError("Only Rhino Gate staff can do that");
}

export async function decide(pullId: string, decision: ReviewDecision, body: string, minutes: number | null) {
  return attempt(async () => {
    await staff();
    if (decision === "request_changes" && !body.trim()) throw new UserFacingError("Say what needs to change");
    await serverBackend.decide(pullId, decision, body.trim(), minutes);
  });
}

export async function setTaskStatus(taskId: string, status: TaskStatus) {
  return attempt(async () => {
    await staff();
    await serverBackend.setTaskStatus(taskId, status);
  });
}

export async function addTask(title: string, kind: TaskKind, businessId: string | null, dueAt: string | null, notes: string) {
  return attempt(async () => {
    await staff();
    if (!title.trim()) throw new UserFacingError("Give the task a title");
    await serverBackend.addTask(title.trim(), kind, businessId, dueAt, notes);
  });
}

export async function setPlan(businessId: string, plan: Plan) {
  return attempt(async () => {
    await staff();
    await serverBackend.setPlan(businessId, plan);
  });
}

export async function dismissFinding(findingId: string) {
  return attempt(async () => {
    await staff();
    await serverBackend.dismissFinding(findingId);
  });
}
