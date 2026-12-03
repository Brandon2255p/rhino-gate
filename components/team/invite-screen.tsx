import { Button, Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { dateTime } from "@/lib/format";
import type { PendingInvite } from "@/lib/models";
import { ROLE_HELP } from "./team-screen";

/** The page an invite link opens: join the account, or why you can't. */
export function InviteScreen({
  invite,
  email,
  accepting,
  error,
  onAccept,
}: {
  invite: PendingInvite | null;
  email: string;
  accepting: boolean;
  error: string | null;
  onAccept: () => void;
}) {
  if (!invite) {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-6">
        <PageHeader eyebrow="Invitation" title="This invite isn't open for you" />
        <Card>
          <p className="mb-3">
            You&apos;re signed in as <strong className="break-all">{email}</strong>. Either the invite was sent to a different
            address, it has expired or been withdrawn, or you&apos;ve already joined.
          </p>
          <p className="mb-5 text-muted">
            Sign out and sign in with the address the invite was sent to, or ask the person who invited you for a new one.
          </p>
          <LinkButton href="/app" variant="secondary">
            Go to your businesses
          </LinkButton>
        </Card>
      </div>
    );
  }
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <PageHeader eyebrow="Invitation" title={`Join ${invite.accountName}`} />
      <Card>
        <p className="mb-3">
          <strong>{invite.invitedBy}</strong> invited you to join <strong>{invite.accountName}</strong> on Rhino Gate as{" "}
          {invite.role === "owner" ? "an owner" : "a member"}.
        </p>
        <p className="mb-3 text-muted">
          As {invite.role === "owner" ? "an owner" : "a member"} you&apos;ll {ROLE_HELP[invite.role]}.
        </p>
        <p className="mb-5 text-sm text-muted">The invite works until {dateTime(invite.expiresAt)}.</p>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button onClick={onAccept} disabled={accepting}>
          {accepting ? "Joining…" : `Join ${invite.accountName}`}
        </Button>
      </Card>
    </div>
  );
}
