import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicShell } from "@/components/shell/app-shell";
import { SignInView } from "./view";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <PublicShell>
      <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-paper p-6 sm:p-8">
        <h1 className="mb-1 font-display text-3xl">Sign in</h1>
        <p className="mb-6 text-muted">Manage your businesses, repositories and reviews.</p>
        <Suspense>
          <SignInView />
        </Suspense>
      </div>
    </PublicShell>
  );
}
