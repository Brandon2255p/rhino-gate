import Link from "next/link";
import { Badge, Button, Card, CardTitle, Empty, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { dateTime } from "@/lib/format";
import type { ConnectScreen as Data } from "@/lib/models";

const ERRORS: Record<string, string> = {
  state: "That install link expired or was started by someone else. Start again from this page.",
  "no-oauth": "GitHub didn't confirm who you are. The app must ask for user authorisation during installation (see docs/github-app.md).",
  "not-yours": "GitHub says you can't see that installation, so we didn't link it.",
  "missing-installation": "GitHub didn't say which installation to link. Try again.",
  link: "We couldn't link that installation.",
};

const ACTIONS: Record<string, string> = {
  "account.created": "Account created",
  "nda.accepted": "NDA accepted",
  "installation.linked": "GitHub connected",
  "analysis.completed": "Pull request analysed",
  "review.decided": "Review decision made",
  "review.published": "Review posted to GitHub",
  "pr.overridden": "Hold overridden",
  "pr.released": "Hold released after review window",
  "pr.merged_while_held": "Merged while held",
  "pr.urgent_requested": "Urgent review requested",
  "business.plan_set": "Plan changed",
};

export function ConnectScreen({
  data,
  installUrls,
  flash,
  signerName,
  agreed,
  error,
  pending,
  onSignerName,
  onAgreed,
  onAcceptNda,
  onAssign,
  onFinishPending,
}: {
  data: Data;
  installUrls: Record<string, string | null>;
  flash: { linked?: string; pending?: string; error?: string; message?: string; updated?: string };
  signerName: string;
  agreed: string | null;
  error: string | null;
  pending: boolean;
  onSignerName: (v: string) => void;
  onAgreed: (accountId: string | null) => void;
  onAcceptNda: (accountId: string) => void;
  onAssign: (repoId: string, businessId: string | null) => void;
  onFinishPending: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="GitHub & repositories" title="Connect your code">
        Install the Rhino Gate GitHub App on the repositories you want reviewed, then put each repository in the business
        it belongs to.
      </PageHeader>

      {flash.linked && <Notice tone="good">GitHub connected: {flash.linked} repositor{flash.linked === "1" ? "y" : "ies"} added. Group them below.</Notice>}
      {flash.updated && <Notice tone="good">Your GitHub App settings were updated.</Notice>}
      {flash.pending && (
        <Notice tone="info" title="Almost there">
          GitHub is still telling us about the new installation.{" "}
          <button type="button" onClick={onFinishPending} disabled={pending} className="font-semibold underline underline-offset-2">
            {pending ? "Linking…" : "Finish connecting"}
          </button>{" "}
          in a few seconds.
        </Notice>
      )}
      {flash.error && (
        <Notice tone="bad" title="GitHub wasn't connected">
          {ERRORS[flash.error] ?? "Something went wrong."} {flash.message}
        </Notice>
      )}
      {error && <Notice tone="bad">{error}</Notice>}

      {data.accounts.length === 0 && (
        <Empty title="Create an account first" action={<Link href="/app" className="font-semibold underline">Go to businesses</Link>}>
          Repositories belong to an account.
        </Empty>
      )}

      {data.accounts.map((acc) => {
        const installs = data.installations.filter((i) => i.accountId === acc.id);
        return (
          <Card key={acc.id}>
            <CardTitle action={acc.ndaAccepted ? <Badge tone="good">NDA accepted</Badge> : <Badge tone="warn">NDA needed</Badge>}>{acc.name}</CardTitle>
            {!acc.ndaAccepted ? (
              <form
                className="flex max-w-2xl flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  onAcceptNda(acc.id);
                }}
              >
                <p>
                  Before we read any code, we sign a mutual NDA with you. In short: we use your code only to review it,
                  keep findings not copies, never train AI on it, and never use your idea to compete with you.{" "}
                  <Link href="/nda" target="_blank" className="font-semibold underline underline-offset-2">
                    Read the full NDA
                  </Link>
                  .
                </p>
                <Field label="Your full name, as signature" htmlFor={`signer-${acc.id}`}>
                  <Input id={`signer-${acc.id}`} autoComplete="name" value={signerName} onChange={(e) => onSignerName(e.target.value)} className="max-w-sm" />
                </Field>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-[#9c3d24]"
                    checked={agreed === acc.id}
                    onChange={(e) => onAgreed(e.target.checked ? acc.id : null)}
                  />
                  <span>I&apos;ve read the NDA and accept it on behalf of {acc.name}.</span>
                </label>
                <Button type="submit" className="self-start" disabled={pending || agreed !== acc.id || signerName.trim().length < 2}>
                  {pending ? "Saving…" : "Accept and continue"}
                </Button>
              </form>
            ) : (
              <div className="flex flex-col gap-4">
                {installs.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {installs.map((i) => (
                      <li key={i.installationId}>
                        <Badge tone="info" className="whitespace-normal">
                          Installed on github.com/{i.githubLogin}
                          {i.linkedAt ? ` · since ${dateTime(i.linkedAt)}` : ""}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">Not connected to GitHub yet.</p>
                )}
                {installUrls[acc.id] ? (
                  <a
                    href={installUrls[acc.id]!}
                    className="inline-flex min-h-11 items-center justify-center self-start rounded-lg bg-kraal px-4 text-sm font-semibold text-white hover:bg-kraal-dark"
                  >
                    {installs.length ? "Add repositories on GitHub" : "Install the GitHub App"}
                  </a>
                ) : (
                  <Notice tone="warn">The GitHub App isn&apos;t configured on this server yet (GITHUB_APP_SLUG).</Notice>
                )}
                <p className="text-sm text-muted">
                  Read-only access to the repositories you choose. To block risky merges, add “Rhino Gate” as a required
                  check in the repository&apos;s branch rules. On GitHub Free, private repositories can&apos;t require checks: you&apos;ll
                  still get the review and an alert if something is merged while held.
                </p>
              </div>
            )}
          </Card>
        );
      })}

      {data.repos.length > 0 && (
        <Card>
          <CardTitle>Group repositories into businesses</CardTitle>
          <p className="-mt-2 mb-4 text-sm text-muted">A repository outside a business gets advisory comments only.</p>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Repository</th>
                  <th className="py-2 pr-4 font-semibold">Account</th>
                  <th className="py-2 font-semibold">Business</th>
                </tr>
              </thead>
              <tbody>
                {data.repos.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="py-2 pr-4 font-mono">
                      {r.fullName} {!r.private && <Badge className="ml-1">public</Badge>}
                    </td>
                    <td className="py-2 pr-4 text-muted">{data.accounts.find((a) => a.id === r.accountId)?.name}</td>
                    <td className="py-2">
                      <label className="sr-only" htmlFor={`biz-${r.id}`}>
                        Business for {r.fullName}
                      </label>
                      <Select
                        id={`biz-${r.id}`}
                        value={r.businessId ?? ""}
                        disabled={pending}
                        onChange={(e) => onAssign(r.id, e.target.value || null)}
                        className="min-w-48"
                      >
                        <option value="">Not in a business</option>
                        {data.businesses
                          .filter((b) => b.accountId === r.accountId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {data.audit.length > 0 && (
        <Card>
          <CardTitle>Audit log</CardTitle>
          <p className="-mt-2 mb-4 text-sm text-muted">Everything that touched your code or decisions, newest first.</p>
          <ul className="divide-y divide-line text-sm">
            {data.audit.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{ACTIONS[a.action] ?? a.action}</span>
                <span className="text-muted">{dateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
