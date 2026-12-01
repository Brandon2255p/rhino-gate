import Link from "next/link";
import { RhinoMark } from "@/components/brand/logo";
import { PublicShell } from "@/components/shell/app-shell";
import { LinkButton } from "@/components/ui";

// The portal's front door. The marketing site lives separately; this page just says where you are.
export default function Home() {
  return (
    <PublicShell wide>
      <section className="flex flex-col items-start gap-6 py-10 sm:py-16">
        <RhinoMark className="h-20 w-auto text-ink" />
        <h1 className="max-w-3xl font-display text-4xl leading-tight sm:text-6xl">The Rhino Gate portal</h1>
        <p className="max-w-2xl text-lg text-muted">
          Add your businesses, connect their repositories, and see every review in one place. Senior human review of
          AI-written code, from Cape Town.
        </p>
        <div className="flex flex-wrap gap-3">
          <LinkButton href="/sign-in">Sign in</LinkButton>
          <LinkButton href="/what-you-get" variant="secondary">
            What you get
          </LinkButton>
        </div>
        <p className="text-sm text-muted">
          Worried about your idea or your code?{" "}
          <Link href="/nda" className="font-semibold text-ink underline underline-offset-2">
            Read our NDA
          </Link>{" "}
          first. You accept it before any code is connected.
        </p>
      </section>
    </PublicShell>
  );
}
