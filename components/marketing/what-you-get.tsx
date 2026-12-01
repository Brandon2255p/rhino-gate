import { Badge } from "@/components/ui";
import { PLANS, TIERS } from "@/lib/format";
import type { Plan, RiskTier } from "@/lib/models";

const CHECKS = [
  { name: "Secrets", tool: "Gitleaks", what: "API keys, passwords and private keys committed to code" },
  { name: "Dependencies", tool: "OSV-Scanner", what: "Known vulnerabilities in the packages your app uses" },
  { name: "Static analysis", tool: "Opengrep + Rhino Gate rules", what: "Injection, unsafe shell calls, weak tokens, keys in browser code" },
  { name: "Risky areas", tool: "Rhino Gate rules", what: "Changes to sign-in, payments, personal data, database security, infrastructure and CI" },
  { name: "Tests", tool: "Rhino Gate", what: "Whether your project has tests, and whether risky changes come with them" },
  { name: "Senior review", tool: "Brandon, with an AI first draft", what: "A plain-English verdict with fix prompts for your AI tool" },
];

const MATRIX: Record<RiskTier, Record<Plan, string>> = {
  t0: { scan: "Not reported", guard: "Passes", partner: "Passes" },
  t1: { scan: "Noted", guard: "Passes, with notes", partner: "Passes, with notes" },
  t2: { scan: "Noted, ranked", guard: "Passes; reviewed after merge", partner: "Passes; reviewed after merge" },
  t3: { scan: "Flagged, with fix prompts", guard: "Held until a senior engineer signs off", partner: "Held, shorter review window" },
  t4: { scan: "Flagged, and we email you", guard: "Blocked, instant alert", partner: "Blocked, instant alert and a call" },
};

export function WhatYouGet() {
  return (
    <div className="flex flex-col gap-12">
      <section>
        <p className="text-sm font-semibold uppercase tracking-wide text-ochre">What Rhino Gate does for you</p>
        <h1 className="mt-1 max-w-3xl font-display text-4xl leading-tight sm:text-5xl">
          Keep building with AI. A senior engineer checks the changes that could hurt you.
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-muted">
          You install a GitHub App and carry on. Every pull request is scored for risk. Everyday changes merge as normal;
          changes to sign-in, payments, customer data or infrastructure wait for a senior review.
        </p>
      </section>

      <section>
        <h2 className="mb-4 font-display text-2xl">How it works</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {[
            ["Connect", "Accept the NDA, install the GitHub App on the repositories you choose (read-only), and tell us what each business does."],
            ["Keep shipping", "Every pull request is risk-scored in minutes. Low-risk changes pass straight away."],
            ["Get a verdict", "Risky changes get a senior review: approve, or a fix list with prompts you paste into Lovable, Bolt, Cursor or Claude Code."],
          ].map(([title, body], i) => (
            <li key={title} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
              <p className="font-display text-3xl text-ochre">{i + 1}</p>
              <p className="mt-1 font-semibold">{title}</p>
              <p className="mt-1 text-muted">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2 className="mb-1 font-display text-2xl">What we run on our side</h2>
        <p className="mb-4 text-muted">You install nothing. These run in a sealed workspace for each review, on the files the change touches.</p>
        <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-line bg-paper">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="border-b border-line bg-sand/60">
              <tr>
                <th className="px-4 py-3 font-semibold">Check</th>
                <th className="px-4 py-3 font-semibold">Catches</th>
                <th className="px-4 py-3 font-semibold">Done by</th>
              </tr>
            </thead>
            <tbody>
              {CHECKS.map((c) => (
                <tr key={c.name} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-semibold">{c.name}</td>
                  <td className="px-4 py-3">{c.what}</td>
                  <td className="px-4 py-3 text-muted">{c.tool}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-1 font-display text-2xl">What happens to each change, by plan</h2>
        <p className="mb-4 text-muted">Each business in your account has its own plan.</p>
        <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-line bg-paper">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-line bg-sand/60">
              <tr>
                <th className="px-4 py-3 font-semibold">Risk</th>
                {(Object.keys(PLANS) as Plan[]).map((p) => (
                  <th key={p} className="px-4 py-3 font-semibold">
                    {PLANS[p].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(TIERS) as RiskTier[]).map((t) => (
                <tr key={t} className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-3">
                    <Badge tone={TIERS[t].tone}>
                      {t.toUpperCase()} · {TIERS[t].label}
                    </Badge>
                    <p className="mt-1 text-xs text-muted">{TIERS[t].blurb}</p>
                  </td>
                  {(Object.keys(PLANS) as Plan[]).map((p) => (
                    <td key={p} className="px-4 py-3">
                      {MATRIX[t][p]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
          <h2 className="mb-2 font-display text-xl">Your code stays yours</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>Read-only access to the repositories you pick. We can never change your code.</li>
            <li>Code is deleted after each review; we keep findings, not copies.</li>
            <li>Never used to train AI, never used to compete with you.</li>
            <li>Every access and decision is in an audit log you can read.</li>
          </ul>
        </div>
        <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
          <h2 className="mb-2 font-display text-xl">Never stuck</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>If a review runs past your window, you choose: keep holding, or release and review after merge.</li>
            <li>Repository admins can override a hold with a label; the review still happens.</li>
            <li>A review is expert advice, not a guarantee. We&apos;ll always tell you plainly what we found.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
