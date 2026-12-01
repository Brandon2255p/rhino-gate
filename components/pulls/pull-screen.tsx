import Link from "next/link";
import { Card, CardTitle, Notice, PageHeader } from "@/components/ui";
import { StatusBadge, TierBadge } from "@/components/ui/risk";
import { dateTime } from "@/lib/format";
import type { PullDetail } from "@/lib/models";
import { FindingList, ReviewHistory, WhyThisTier } from "./findings";

export function PullScreen({ data, copied, onCopy }: { data: PullDetail; copied: string | null; onCopy: (id: string, text: string) => void }) {
  const { pull, analysis } = data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={`${pull.repo} #${pull.number}`}
        title={pull.title}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <TierBadge tier={pull.riskTier} />
            <StatusBadge status={pull.status} />
          </div>
        }
      >
        {pull.businessName && pull.businessId && (
          <>
            <Link href={`/app/businesses/${pull.businessId}`} className="font-semibold text-ink underline underline-offset-2">
              {pull.businessName}
            </Link>{" "}
            ·{" "}
          </>
        )}
        <a href={pull.htmlUrl} className="font-semibold text-ink underline underline-offset-2">
          Open on GitHub
        </a>
      </PageHeader>

      {pull.status === "held" && pull.slaDueAt && (
        <Notice tone="warn" title="Waiting for a senior review">
          Expected by {dateTime(pull.slaDueAt)}. Everyday changes in other pull requests keep merging as normal.
        </Notice>
      )}
      {pull.status === "blocked" && (
        <Notice tone="critical" title="Blocked: fix the critical problem before merging">
          If a secret was committed, treat it as leaked: rotate it, don&apos;t just delete it.
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardTitle>What we found</CardTitle>
          <FindingList findings={data.findings.filter((f) => !f.dismissed)} copied={copied} onCopy={onCopy} />
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Senior review</CardTitle>
            <ReviewHistory reviews={data.reviews} />
          </Card>
          {analysis && (
            <Card>
              <CardTitle>Why this risk level</CardTitle>
              <WhyThisTier analysis={analysis} />
            </Card>
          )}
        </div>
      </div>
      <p className="text-sm text-muted">Findings are expert advice, not a guarantee that the code is secure.</p>
    </div>
  );
}
