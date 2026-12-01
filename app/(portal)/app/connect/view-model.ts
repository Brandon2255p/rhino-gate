"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { acceptNda, assignRepo, finishPendingInstall } from "@/lib/actions/customer";
import type { ActionResult } from "@/lib/actions/result";

export function useConnectViewModel() {
  const router = useRouter();
  const [signerName, setSignerName] = useState("");
  const [agreed, setAgreed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) return setError(res.error);
      after?.();
      router.refresh();
    });

  return {
    signerName,
    agreed,
    error,
    pending,
    onSignerName: setSignerName,
    onAgreed: setAgreed,
    onAcceptNda: (accountId: string) => run(() => acceptNda(accountId, signerName), () => setAgreed(null)),
    onAssign: (repoId: string, businessId: string | null) => run(() => assignRepo(repoId, businessId)),
    onFinishPending: () =>
      start(async () => {
        setError(null);
        const res = await finishPendingInstall();
        if (!res.ok) return setError(res.error);
        router.replace(`/app/connect?linked=${res.data}`);
        router.refresh();
      }),
  };
}
