"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { EMPTY_PROFILE, STEPS, type ProfileChange, type StepId } from "@/components/business/profile-fields";
import { createBusiness } from "@/lib/actions/customer";
import type { BusinessProfile } from "@/lib/models";

export function useNewBusinessViewModel(accountId: string) {
  const router = useRouter();
  const [step, setStep] = useState<StepId>("basics");
  const [profile, setProfile] = useState<BusinessProfile>(EMPTY_PROFILE);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const index = STEPS.findIndex((s) => s.id === step);

  const save = (finished: boolean) =>
    start(async () => {
      setError(null);
      const res = await createBusiness(accountId, profile, finished);
      if (!res.ok) return setError(res.error);
      router.push(`/app/businesses/${res.data}${finished ? "?welcome=1" : ""}`);
    });

  const onChange: ProfileChange = (key, value) => setProfile((p) => ({ ...p, [key]: value }));

  return {
    step,
    profile,
    error,
    pending,
    onChange,
    onBack: () => setStep(STEPS[Math.max(0, index - 1)]!.id),
    onNext: () => {
      setError(null);
      setStep(STEPS[Math.min(STEPS.length - 1, index + 1)]!.id);
    },
    onFinish: () => save(true),
    onSaveDraft: () => save(false),
  };
}
