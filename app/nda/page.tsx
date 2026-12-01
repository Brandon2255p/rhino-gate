import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/shell/app-shell";
import { NDA_SECTIONS, NDA_TITLE, NDA_VERSION } from "@/lib/nda";

export const metadata: Metadata = {
  title: "NDA",
  description: "How Rhino Gate keeps your code and your business idea confidential.",
};

export default function NdaPage() {
  return (
    <PublicShell wide>
      <article className="mx-auto max-w-3xl rounded-[var(--radius-card)] border border-line bg-paper p-6 sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-ochre">Version {NDA_VERSION}</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl">{NDA_TITLE}</h1>
        <p className="mt-4 text-lg text-muted">
          In short: your code and your idea are yours. We read your code only to review it, keep nothing we don&apos;t need,
          never train AI on it, and never use it to compete with you.
        </p>
        <div className="mt-8 flex flex-col gap-7">
          {NDA_SECTIONS.map((s) => (
            <section key={s.heading}>
              <h2 className="mb-2 font-display text-xl">{s.heading}</h2>
              <div className="flex flex-col gap-2 leading-relaxed">
                {s.body.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
        <p className="mt-10 border-t border-line pt-6 text-sm text-muted">
          You accept this agreement for your account in the portal, under{" "}
          <Link href="/app/connect" className="font-semibold text-ink underline underline-offset-2">
            GitHub &amp; repos
          </Link>
          , before any code is connected. Every acceptance is recorded with your name and the date.
        </p>
      </article>
    </PublicShell>
  );
}
