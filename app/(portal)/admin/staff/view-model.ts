"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { StaffDraft } from "@/components/admin/staff-screen";
import { addStaff, assignCustomer, removeStaff, revokeStaffInvite, setStaffRole, unassignCustomer } from "@/lib/actions/admin";
import type { ActionResult } from "@/lib/actions/result";
import type { StaffRole } from "@/lib/models";

export function useStaffViewModel() {
  const router = useRouter();
  const [draft, setDraft] = useState<StaffDraft>({ email: "", role: "reviewer" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run<T>(key: string, action: () => Promise<ActionResult<T>>, done: (data: T) => string) {
    setBusy(key);
    setNotice(null);
    setError(null);
    const res = await action();
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setNotice(done(res.data));
    router.refresh();
    return true;
  }

  return {
    draft,
    busy,
    error,
    notice,
    onDraft: setDraft,
    onAdd: () => {
      const email = draft.email.trim();
      void run("add", () => addStaff(email, draft.role), (r) =>
        r === "added"
          ? `${email} is on the staff now. Assign them a customer below.`
          : `${email} will be on the staff from their first sign-in. They'll get an email.`,
      ).then((ok) => ok && setDraft({ email: "", role: "reviewer" }));
    },
    onRevoke: (inviteId: string) => void run(`revoke:${inviteId}`, () => revokeStaffInvite(inviteId), () => "Withdrawn."),
    onRole: (profileId: string, role: StaffRole) =>
      void run(`role:${profileId}`, () => setStaffRole(profileId, role), () =>
        role === "lead" ? "Now a lead: they see every customer." : "Now a reviewer: they see only their assigned customers.",
      ),
    onRemove: (profileId: string, name: string) => {
      if (!window.confirm(`Take ${name} off the staff? They lose access to every customer, and their open tasks are handed on.`)) return;
      void run(`remove:${profileId}`, () => removeStaff(profileId), () => `${name} is no longer on the staff.`);
    },
    onAssign: (profileId: string, accountId: string) =>
      void run(`assign:${profileId}`, () => assignCustomer(profileId, accountId), () => "Assigned. They see that customer now, and take its unassigned tasks."),
    onUnassign: (profileId: string, accountId: string, customer: string) => {
      if (!window.confirm(`Take them off ${customer}? Their open tasks there go to the customer's other reviewers.`)) return;
      void run(`unassign:${profileId}`, () => unassignCustomer(profileId, accountId), () => `Taken off ${customer}.`);
    },
  };
}
