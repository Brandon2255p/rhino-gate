import Link from "next/link";
import { Badge, Card, Empty, Notice, PageHeader, Select } from "@/components/ui";
import { PLANS } from "@/lib/format";
import type { CustomerRow, Plan } from "@/lib/models";

export function CustomersScreen({
  rows,
  isLead,
  error,
  pending,
  onPlan,
}: {
  rows: CustomerRow[];
  /** leads see every customer, set plans and assign reviewers; reviewers see their own customers */
  isLead: boolean;
  error: string | null;
  pending: boolean;
  onPlan: (businessId: string, plan: Plan) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Staff" title="Customers">
        {isLead ? (
          <>
            Every account and its businesses. Set each business&apos;s plan once it&apos;s paid for, and assign reviewers on the{" "}
            <Link href="/admin/staff" className="font-semibold text-kraal underline">
              Staff
            </Link>{" "}
            page.
          </>
        ) : (
          "The customers assigned to you, and their businesses."
        )}
      </PageHeader>
      {error && <Notice tone="bad">{error}</Notice>}
      {rows.length === 0 && <Empty title={isLead ? "No customers yet" : "No customers assigned to you yet"} />}
      {rows.map((a) => (
        <Card key={a.accountId}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl">{a.accountName}</h2>
            {a.ndaAccepted ? <Badge tone="good">NDA accepted</Badge> : <Badge tone="warn">NDA not accepted</Badge>}
          </div>
          <p className="-mt-2 mb-4 text-sm text-muted">
            {a.reviewers.length
              ? `Reviewers: ${a.reviewers.join(", ")}`
              : isLead
                ? "No reviewer assigned: its tasks wait on the board, unassigned."
                : "No reviewer assigned."}
          </p>
          {a.businesses.length === 0 ? (
            <p className="text-sm text-muted">No businesses yet.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="border-b border-line">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Business</th>
                    <th className="py-2 pr-4 font-semibold">Repos</th>
                    <th className="py-2 font-semibold">Plan</th>
                  </tr>
                </thead>
                <tbody>
                  {a.businesses.map((b) => (
                    <tr key={b.id} className="border-b border-line align-top last:border-0">
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{b.name}</p>
                        <p className="line-clamp-2 text-muted">{b.intent}</p>
                      </td>
                      <td className="py-3 pr-4">{b.repoCount}</td>
                      <td className="py-3">
                        {isLead ? (
                          <>
                            <label className="sr-only" htmlFor={`plan-${b.id}`}>
                              Plan for {b.name}
                            </label>
                            <Select id={`plan-${b.id}`} value={b.plan} disabled={pending} onChange={(e) => onPlan(b.id, e.target.value as Plan)} className="min-w-36">
                              {(Object.keys(PLANS) as Plan[]).map((p) => (
                                <option key={p} value={p}>
                                  {PLANS[p].label}
                                </option>
                              ))}
                            </Select>
                          </>
                        ) : (
                          <Badge>{PLANS[b.plan].label}</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
