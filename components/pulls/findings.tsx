import { Badge, Button } from "@/components/ui";
import { SeverityBadge } from "@/components/ui/risk";
import type { AnalysisResult, Finding, Review } from "@/lib/models";
import { TIERS, dateTime } from "@/lib/format";

const ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;

export function FindingList({
  findings,
  copied,
  onCopy,
  onDismiss,
}: {
  findings: Finding[];
  copied: string | null;
  onCopy: (id: string, text: string) => void;
  onDismiss?: (id: string) => void;
}) {
  const sorted = [...findings].filter((f) => f.severity !== "info").sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  if (!sorted.length) return <p className="text-muted">Nothing to fix in this change.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {sorted.map((f) => (
        <li key={f.id} className={`rounded-lg border border-line bg-white p-4 ${f.dismissed ? "opacity-60" : ""}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={f.severity} />
              <h3 className="font-semibold">{f.title}</h3>
              {f.dismissed && <Badge>Dismissed</Badge>}
            </div>
            <span className="text-xs text-muted">{f.tool}</span>
          </div>
          {f.path && (
            <p className="mt-1 break-all font-mono text-xs text-muted">
              {f.path}
              {f.line ? `:${f.line}` : ""}
            </p>
          )}
          {f.detail && <p className="mt-2 text-sm leading-relaxed">{f.detail}</p>}
          {f.fixPrompt && (
            <div className="mt-3 rounded-md bg-sand/70 p-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Fix prompt for your AI tool</p>
                <Button variant="ghost" className="min-h-9 px-2 text-xs" onClick={() => onCopy(f.id, f.fixPrompt)}>
                  {copied === f.id ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="whitespace-pre-line text-sm">{f.fixPrompt}</p>
            </div>
          )}
          {onDismiss && !f.dismissed && (
            <Button variant="ghost" className="mt-2 min-h-9 px-2 text-xs" onClick={() => onDismiss(f.id)}>
              Dismiss as false positive
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function WhyThisTier({ analysis }: { analysis: AnalysisResult }) {
  const top = analysis.reasons.filter((r) => r.tier === analysis.riskTier && r.tier >= "t2").slice(0, 8);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        <strong>{TIERS[analysis.riskTier].label}</strong>: {TIERS[analysis.riskTier].blurb.toLowerCase()}. {analysis.filesChanged} file(s),{" "}
        {analysis.linesChanged} line(s) changed.
      </p>
      {top.length > 0 && (
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {top.map((r, i) => (
            <li key={i}>
              {r.path && <span className="break-all font-mono text-xs">{r.path}</span>} {r.path ? "· " : ""}
              {r.reason}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {Object.entries(analysis.tools).map(([name, t]) => (
          <Badge key={name} tone={t.ok ? "good" : "neutral"}>
            {name}
            {t.ok ? ` · ${t.findings}` : " · not run"}
          </Badge>
        ))}
      </div>
      {analysis.tests.framework === null && <p className="text-muted">No test framework found in this repository.</p>}
    </div>
  );
}

export function ReviewHistory({ reviews }: { reviews: Review[] }) {
  if (!reviews.length) return <p className="text-muted">No human review yet.</p>;
  const label = { approve: "Approved", request_changes: "Changes requested", approve_with_notes: "Approved with notes" } as const;
  return (
    <ul className="flex flex-col gap-4">
      {reviews.map((r) => (
        <li key={r.id} className="border-l-4 border-ochre pl-4">
          <p className="font-semibold">
            {label[r.decision]} <span className="font-normal text-muted">by {r.reviewer} · {dateTime(r.createdAt)}</span>
          </p>
          {r.body && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{r.body}</p>}
          {!r.publishedAt && <p className="mt-1 text-xs text-muted">Posting to GitHub…</p>}
        </li>
      ))}
    </ul>
  );
}
