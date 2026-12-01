"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setPlan } from "@/lib/actions/admin";
import type { Plan } from "@/lib/models";

export function useCustomersViewModel() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return {
    error,
    pending,
    onPlan: (businessId: string, plan: Plan) =>
      start(async () => {
        setError(null);
        const res = await setPlan(businessId, plan);
        if (!res.ok) return setError(res.error);
        router.refresh();
      }),
  };
}
