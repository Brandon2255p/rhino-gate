import Link from "next/link";
import { Badge, Button, Card, CardTitle, DefinitionList, Field, Input, Notice, PageHeader, TextArea } from "@/components/ui";
import { StatusBadge, TierBadge } from "@/components/ui/risk";
import { FindingList, ReviewHistory, WhyThisTier } from "@/components/pulls/findings";
import { PLANS, dateTime, relative } from "@/lib/format";
import type { CodeSnapshot, ReviewDecision, ReviewScreen as Data } from "@/lib/models";
import { CodeView } from "./code-view";

export function ReviewScreen({
  data,
  code,
  decision,
  body,
  minutes,
  copied,
  error,
  pending,
  onDecision,
  onBody,
  onMinutes,
  onUseDraft,
  onSubmit,
  onCopy,
  onDismiss,
}: {
  data: Data;
  code: { snapshot: CodeSnapshot | null } & Omit<Parameters<typeof CodeView>[0], "code" | "findings">;
  decision: ReviewDecision;
  body: string;
  minutes: string;
  copied: string | null;
  error: string | null;
  pending: boolean;
  onDecision: (d: ReviewDecision) => void;
  onBody: (v: string) => void;
  onMinutes: (v: string) => void;
  onUseDraft: () => void;
  onSubmit: () => void;
  onCopy: (id: string, text: string) => void;
  onDismiss: (id: string) => void;
}) {
  const { pull, analysis, business } = data;
  const open = pull.state === "open";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={`Review · ${pull.repo} #${pull.number}`}
        title={pull.title}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <TierBadge tier={pull.riskTier} />
            <StatusBadge status={pull.status} />
          </div>
        }
      >
        by {pull.authorLogin} · commit <span className="font-mono">{pull.headSha.slice(0, 7)}</span>
        {pull.slaDueAt && pull.status === "held" && <> · review due {relative(pull.slaDueAt)} ({dateTime(pull.slaDueAt)})</>} ·{" "}
        <a href={pull.htmlUrl} target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-2">
          Open on GitHub
        </a>
      </PageHeader>

      {pull.isDraft && <Notice tone="info">This pull request is still a draft.</Notice>}
      {!open && <Notice tone="info">This pull request is {pull.state}. A decision now is recorded as notes for the founder.</Notice>}

      <CodeView code={code.snapshot} findings={data.findings} {...code} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle action={analysis && <Badge>~{analysis.effortMinutes} min estimated</Badge>}>Findings</CardTitle>
            <FindingList findings={data.findings} copied={copied} onCopy={onCopy} onDismiss={onDismiss} />
          </Card>

          <Card>
            <CardTitle
              action={
                analysis?.aiDraft && (
                  <Button variant="ghost" onClick={onUseDraft}>
                    Start from the AI draft
                  </Button>
                )
              }
            >
              Your decision
            </CardTitle>
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
              }}
            >
              {error && <Notice tone="bad">{error}</Notice>}
              <fieldset className="grid gap-2 sm:grid-cols-3">
                <legend className="mb-2 text-sm font-semibold">Decision</legend>
                {(
                  [
                    ["approve", "Approve", "Clears the hold"],
                    ["approve_with_notes", "Approve with notes", "Clears it, with advice"],
                    ["request_changes", "Request changes", "Fails the check"],
                  ] as const
                ).map(([value, title, blurb]) => (
                  <label key={value} className="flex cursor-pointer gap-3 rounded-lg border border-line-strong bg-white p-3 has-[:checked]:border-ink">
                    <input type="radio" name="decision" className="mt-1 size-4 accent-[#9c3d24]" checked={decision === value} onChange={() => onDecision(value)} />
                    <span>
                      <span className="block font-semibold">{title}</span>
                      <span className="block text-sm text-muted">{blurb}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <Field label="Message to the founder" htmlFor="body" hint="Posted on the pull request as written. Plain English; markdown works.">
                <TextArea id="body" rows={12} value={body} onChange={(e) => onBody(e.target.value)} className="font-mono text-sm" />
              </Field>
              <Field label="Minutes spent" htmlFor="minutes" hint="Refines the effort estimates.">
                <Input id="minutes" type="number" min={0} max={600} value={minutes} onChange={(e) => onMinutes(e.target.value)} className="max-w-28" />
              </Field>
              <Button type="submit" className="self-start" disabled={pending} variant={decision === "request_changes" ? "danger" : "primary"}>
                {pending
                  ? "Saving…"
                  : (decision === "request_changes" ? "Request changes" : "Approve and post") +
                    (code.comments.length ? ` with ${code.comments.length} line comment${code.comments.length > 1 ? "s" : ""}` : "")}
              </Button>
            </form>
          </Card>

          <Card>
            <CardTitle>History</CardTitle>
            <ReviewHistory reviews={data.reviews} />
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle action={business && <Badge tone="info">{PLANS[business.plan].label}</Badge>}>Business context</CardTitle>
            {business ? (
              <DefinitionList
                items={[
                  { term: "Business", value: business.name },
                  { term: "What it does", value: business.intent },
                  { term: "Who uses it", value: business.customers },
                  { term: "Stack", value: [business.framework, business.hosting, business.database].filter(Boolean).join(" · ") },
                  { term: "Sign-in", value: business.authProvider },
                  { term: "Payments", value: business.paymentsProvider },
                  { term: "Personal data", value: business.dataHeld },
                  { term: "AI tools", value: business.aiTools.join(", ") },
                ]}
              />
            ) : (
              <p className="text-muted">This repository isn&apos;t in a business yet.</p>
            )}
          </Card>

          {data.knowledge.length > 0 && (
            <Card>
              <CardTitle>Knowledge base</CardTitle>
              <ul className="flex flex-col gap-4">
                {data.knowledge.map((k) => (
                  <li key={k.id}>
                    <p className="font-semibold">
                      {k.title} <Badge className="ml-1">{k.kind}</Badge>
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{k.body}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {analysis && (
            <Card>
              <CardTitle>Why this risk level</CardTitle>
              <WhyThisTier analysis={analysis} />
            </Card>
          )}

          <Link href="/admin" className="font-semibold underline underline-offset-2">
            Back to the board
          </Link>
        </div>
      </div>
    </div>
  );
}
