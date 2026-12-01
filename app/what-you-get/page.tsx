import type { Metadata } from "next";
import { WhatYouGet } from "@/components/marketing/what-you-get";
import { PublicShell } from "@/components/shell/app-shell";

export const metadata: Metadata = {
  title: "What you get",
  description: "How Rhino Gate reviews AI-written code: the checks we run, and what happens to each change on each plan.",
};

export default function WhatYouGetPage() {
  return (
    <PublicShell wide>
      <WhatYouGet />
    </PublicShell>
  );
}
