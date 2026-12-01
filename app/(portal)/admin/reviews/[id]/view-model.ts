"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { decide, dismissFinding } from "@/lib/actions/admin";
import type { ReviewDecision, ReviewScreen } from "@/lib/models";

export function useReviewViewModel(data: ReviewScreen) {
  const router = useRouter();
  const [decision, setDecision] = useState<ReviewDecision>(data.pull.state === "open" ? "approve" : "approve_with_notes");
  const [body, setBody] = useState("");
  const [minutes, setMinutes] = useState(data.analysis?.effortMinutes ? String(data.analysis.effortMinutes) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return {
    decision,
    body,
    minutes,
    error,
    pending,
    onDecision: setDecision,
    onBody: setBody,
    onMinutes: setMinutes,
    onUseDraft: () => setBody(data.analysis?.aiDraft ?? ""),
    onSubmit: () =>
      start(async () => {
        setError(null);
        const res = await decide(data.pull.id, decision, body, minutes ? Number(minutes) : null);
        if (!res.ok) return setError(res.error);
        router.push("/admin");
        router.refresh();
      }),
    onDismiss: (findingId: string) =>
      start(async () => {
        const res = await dismissFinding(findingId);
        if (!res.ok) return setError(res.error);
        router.refresh();
      }),
  };
}
