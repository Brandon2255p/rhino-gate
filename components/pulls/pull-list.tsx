import Link from "next/link";
import { StatusBadge, TierBadge } from "@/components/ui/risk";
import { isOverdue, relative } from "@/lib/format";
import type { PullSummary } from "@/lib/models";

export function PullList({ pulls, hrefFor, showBusiness = true }: { pulls: PullSummary[]; hrefFor: (id: string) => string; showBusiness?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {pulls.map((p) => (
        <li key={p.id}>
          <Link href={hrefFor(p.id)} className="flex flex-col gap-2 py-3 hover:bg-sand/50 sm:flex-row sm:items-center sm:justify-between sm:px-2">
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {p.title} <span className="font-normal text-muted">#{p.number}</span>
              </p>
              <p className="truncate text-sm text-muted">
                {p.repo}
                {showBusiness && p.businessName ? ` · ${p.businessName}` : ""} · updated {relative(p.updatedAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {p.status === "held" && p.slaDueAt && (
                <span className={isOverdue(p.slaDueAt) ? "text-sm font-semibold text-kraal" : "text-sm text-muted"}>
                  review due {relative(p.slaDueAt)}
                </span>
              )}
              <TierBadge tier={p.riskTier} />
              <StatusBadge status={p.status} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
