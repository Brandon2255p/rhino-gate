"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { InviteDraft } from "@/components/team/team-screen";
import { inviteMember, removeMember, revokeInvite, setMemberRole } from "@/lib/actions/customer";
import type { ActionResult } from "@/lib/actions/result";
import type { AccountRole } from "@/lib/models";

export function useTeamViewModel() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, InviteDraft>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  async function run<T>(key: string, accountId: string, action: () => Promise<ActionResult<T>>, done?: string) {
    setBusy(key);
    setNotice(null);
    setErrors((e) => ({ ...e, [accountId]: "" }));
    const res = await action();
    setBusy(null);
    if (!res.ok) return setErrors((e) => ({ ...e, [accountId]: res.error }));
    if (done) setNotice(done);
    router.refresh();
  }

  return {
    drafts,
    busy,
    errors,
    notice,
    onDraft: (accountId: string, d: InviteDraft) => setDrafts((x) => ({ ...x, [accountId]: d })),
    onInvite: (accountId: string) => {
      const d = drafts[accountId] ?? { email: "", role: "member" as const };
      void run(`invite:${accountId}`, accountId, () => inviteMember(accountId, d.email, d.role), `Invited ${d.email.trim()}. They'll get an email with a link to join.`).then(
        () => setDrafts((x) => ({ ...x, [accountId]: { email: "", role: "member" } })),
      );
    },
    onResend: (accountId: string, email: string, role: AccountRole) =>
      void run(`resend:${email}`, accountId, () => inviteMember(accountId, email, role), `Sent ${email} a fresh invite, good for 7 days.`),
    onRevoke: (accountId: string, inviteId: string) => void run(`revoke:${inviteId}`, accountId, () => revokeInvite(inviteId), "Invite withdrawn."),
    onRole: (accountId: string, profileId: string, role: AccountRole) =>
      void run(`role:${profileId}`, accountId, () => setMemberRole(accountId, profileId, role), "Role changed."),
    onRemove: (accountId: string, profileId: string, name: string, isMe: boolean) => {
      const question = isMe ? "Leave this account? You'll lose access to its businesses and reviews." : `Remove ${name} from this account?`;
      if (!window.confirm(question)) return;
      void run(`remove:${profileId}`, accountId, () => removeMember(accountId, profileId), isMe ? "You left the account." : `${name} was removed.`).then(() => {
        if (isMe) router.push("/app");
      });
    },
  };
}
