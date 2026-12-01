"use client";

import { SignInForm } from "@/components/auth/sign-in-form";
import { useSignInViewModel } from "./view-model";

export function SignInView() {
  const vm = useSignInViewModel();
  return <SignInForm {...vm} />;
}
