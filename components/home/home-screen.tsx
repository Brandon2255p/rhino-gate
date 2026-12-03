import Link from "next/link";
import { Badge, Button, Card, CardTitle, Empty, Field, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { PullList } from "@/components/pulls/pull-list";
import { PLANS } from "@/lib/format";
import type { HomeScreen as Data } from "@/lib/models";

export function HomeScreen({
  data,
  accountName,
  creating,
  error,
  onAccountName,
  onCreateAccount,
}: {
  data: Data;
  accountName: string;
  creating: boolean;
  error: string | null;
  onAccountName: (v: string) => void;
  onCreateAccount: () => void;
}) {
  const { accounts, businesses } = data;
  const needsNda = accounts.filter((a) => !a.ndaAccepted);
  const first = data.me.name ? data.me.name.split(" ")[0] : null;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Your businesses" title={first ? `Hello, ${first}` : "Welcome to Rhino Gate"}>
        Each business has its own repositories, plan and context, so they&apos;re reviewed separately.
      </PageHeader>

      {data.invites.map((i) => (
        <Notice key={i.id} tone="info" title={`${i.invitedBy} invited you to ${i.accountName}`}>
          Join as {i.role === "owner" ? "an owner" : "a member"} to see its businesses and reviews.{" "}
          <Link href={`/invite/${i.id}`} className="font-semibold underline underline-offset-2">
            See the invite
          </Link>
        </Notice>
      ))}

      {accounts.length === 0 ? (
        <Card>
          <CardTitle>Start with an account</CardTitle>
          <p className="mb-5 max-w-xl text-muted">
            An account is you (or your company). It can hold several businesses, each with its own repositories.
          </p>
          <form
            className="flex max-w-lg flex-col gap-4 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              onCreateAccount();
            }}
          >
            <div className="flex-1">
              <Field label="Account name" htmlFor="account-name" error={error ?? undefined}>
                <Input id="account-name" placeholder="e.g. Lerato Ventures" value={accountName} onChange={(e) => onAccountName(e.target.value)} />
              </Field>
            </div>
            <Button type="submit" disabled={creating || !accountName.trim()}>
              {creating ? "Creating…" : "Create account"}
            </Button>
          </form>
        </Card>
      ) : (
        <>
          {needsNda.length > 0 && (
            <Notice tone="warn" title="One step before we can review code">
              Accept the NDA for {needsNda.map((a) => a.name).join(", ")} under{" "}
              <Link href="/app/connect" className="font-semibold underline underline-offset-2">
                GitHub &amp; repos
              </Link>
              . No code is read until you do.
            </Notice>
          )}
          {data.unassignedRepos > 0 && (
            <Notice tone="info" title={`${data.unassignedRepos} connected repositor${data.unassignedRepos === 1 ? "y isn't" : "ies aren't"} in a business yet`}>
              Pull requests in them get advisory comments only.{" "}
              <Link href="/app/connect" className="font-semibold underline underline-offset-2">
                Group them
              </Link>{" "}
              so each is reviewed with the right context and plan.
            </Notice>
          )}

          {accounts.map((account) => {
            const mine = businesses.filter((b) => b.accountId === account.id);
            return (
              <section key={account.id} aria-labelledby={`acc-${account.id}`} className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id={`acc-${account.id}`} className="font-display text-2xl">
                    {account.name}
                  </h2>
                  <LinkButton href={`/app/businesses/new?account=${account.id}`} variant="secondary">
                    Add a business
                  </LinkButton>
                </div>
                {mine.length === 0 ? (
                  <Empty
                    title="No businesses yet"
                    action={<LinkButton href={`/app/businesses/new?account=${account.id}`}>Add your first business</LinkButton>}
                  >
                    Tell us what the business does and how it&apos;s built. It takes about three minutes and makes every
                    review sharper.
                  </Empty>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {mine.map((b) => (
                      <Link
                        key={b.id}
                        href={`/app/businesses/${b.id}`}
                        className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-paper p-5 transition-colors hover:border-line-strong"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-display text-xl leading-tight">{b.name}</p>
                          <Badge tone={b.plan === "scan" ? "neutral" : "info"}>{PLANS[b.plan].label}</Badge>
                        </div>
                        <p className="line-clamp-2 text-sm text-muted">{b.intent || "No description yet."}</p>
                        <div className="mt-auto flex flex-wrap gap-2 text-sm">
                          <Badge>
                            {b.repoCount} repo{b.repoCount === 1 ? "" : "s"}
                          </Badge>
                          {b.heldCount > 0 && <Badge tone="warn">{b.heldCount} held for review</Badge>}
                          {!b.onboarded && <Badge tone="bad">Setup unfinished</Badge>}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            );
          })}

          <Card>
            <CardTitle action={<LinkButton href="/app/connect" variant="ghost">GitHub &amp; repos</LinkButton>}>Recent pull requests</CardTitle>
            {data.recentPulls.length === 0 ? (
              <p className="text-muted">Nothing yet. Pull requests show up here as soon as a connected repository opens one.</p>
            ) : (
              <PullList pulls={data.recentPulls} hrefFor={(id) => `/app/pulls/${id}`} />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
