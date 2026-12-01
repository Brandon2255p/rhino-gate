"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createAccount } from "@/lib/actions/customer";

export function useHomeViewModel() {
  const router = useRouter();
  const [accountName, setAccountName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, start] = useTransition();
  return {
    accountName,
    creating,
    error,
    onAccountName: setAccountName,
    onCreateAccount: () =>
      start(async () => {
        setError(null);
        const res = await createAccount(accountName);
        if (!res.ok) return setError(res.error);
        router.refresh();
      }),
  };
}
