"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { sendCode, verifyCode } from "@/lib/actions/auth";

/** Only same-site paths, so a crafted link can't send people elsewhere after signing in */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/app";
}

export function useSignInViewModel() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return {
    step,
    email,
    code,
    error,
    pending,
    onEmail: setEmail,
    onCode: setCode,
    onSend: () =>
      start(async () => {
        setError(null);
        const res = await sendCode(email);
        if (res.ok) setStep("code");
        else setError(res.error);
      }),
    onVerify: () =>
      start(async () => {
        setError(null);
        const res = await verifyCode(email, code);
        if (!res.ok) return setError(res.error);
        router.replace(safeNext(params.get("next")));
        router.refresh();
      }),
    onBack: () => {
      setStep("email");
      setCode("");
      setError(null);
    },
  };
}
