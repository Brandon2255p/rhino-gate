"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { acceptInvite } from "@/lib/actions/customer";
import type { PendingInvite } from "@/lib/models";

export function useInviteViewModel(invite: PendingInvite | null) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [accepting, start] = useTransition();
  return {
    error,
    accepting,
    onAccept: () =>
      start(async () => {
        if (!invite) return;
        setError(null);
        const res = await acceptInvite(invite.id);
        if (!res.ok) return setError(res.error);
        router.push("/app");
        router.refresh();
      }),
  };
}
