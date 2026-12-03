"use client";

import { InviteScreen } from "@/components/team/invite-screen";
import type { PendingInvite } from "@/lib/models";
import { useInviteViewModel } from "./view-model";

export function InviteView({ invite, email }: { invite: PendingInvite | null; email: string }) {
  const vm = useInviteViewModel(invite);
  return <InviteScreen invite={invite} email={email} {...vm} />;
}
