import { Badge, Button, Card, CardTitle, Empty, Field, Input, LinkButton, Notice, PageHeader, Select } from "@/components/ui";
import { dateTime, relative } from "@/lib/format";
import type { AccountRole, AccountTeam, TeamScreen as Data } from "@/lib/models";

/** What each role can do, finishing "As an owner/a member you'll…" */
export const ROLE_HELP: Record<AccountRole, string> = {
  owner: "see everything a member sees, and also connect GitHub, sign the NDA, and manage the team and plan",
  member: "see the account's businesses, pull requests and reviews, and add business context",
};

export interface InviteDraft {
  email: string;
  role: AccountRole;
}

/**
 * Who's in each of your accounts, and who's been invited. Owners invite by email, change roles and remove people;
 * anyone can leave. Everyone in an account gets the critical-finding and decision emails.
 */
export function TeamScreen({
  data,
  drafts,
  busy,
  errors,
  notice,
  origin,
  copied,
  onDraft,
  onInvite,
  onRevoke,
  onResend,
  onRole,
  onRemove,
  onCopy,
}: {
  data: Data;
  drafts: Record<string, InviteDraft>;
  busy: string | null;
  errors: Record<string, string>;
  notice: string | null;
  origin: string;
  copied: string | null;
  onDraft: (accountId: string, d: InviteDraft) => void;
  onInvite: (accountId: string) => void;
  onRevoke: (accountId: string, inviteId: string) => void;
  onResend: (accountId: string, email: string, role: AccountRole) => void;
  onRole: (accountId: string, profileId: string, role: AccountRole) => void;
  onRemove: (accountId: string, profileId: string, name: string, isMe: boolean) => void;
  onCopy: (id: string, text: string) => void;
}) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Your team" title="Team">
        Invite co-founders, contractors or your developer. Everyone in an account sees its businesses and reviews, and
        gets the emails about critical problems and review decisions.
      </PageHeader>
      {notice && <Notice tone="good">{notice}</Notice>}
      {data.teams.length === 0 ? (
        <Empty title="No account yet" action={<LinkButton href="/app">Create an account</LinkButton>}>
          Create an account first, then invite people to it.
        </Empty>
      ) : (
        data.teams.map((team) => (
          <AccountTeamCard
            key={team.account.id}
            team={team}
            draft={drafts[team.account.id] ?? { email: "", role: "member" }}
            busy={busy}
            error={errors[team.account.id] ?? null}
            origin={origin}
            copied={copied}
            onDraft={(d) => onDraft(team.account.id, d)}
            onInvite={() => onInvite(team.account.id)}
            onRevoke={(id) => onRevoke(team.account.id, id)}
            onResend={(email, role) => onResend(team.account.id, email, role)}
            onRole={(profileId, role) => onRole(team.account.id, profileId, role)}
            onRemove={(profileId, name, isMe) => onRemove(team.account.id, profileId, name, isMe)}
            onCopy={onCopy}
          />
        ))
      )}
    </div>
  );
}

function AccountTeamCard({
  team,
  draft,
  busy,
  error,
  origin,
  copied,
  onDraft,
  onInvite,
  onRevoke,
  onResend,
  onRole,
  onRemove,
  onCopy,
}: {
  team: AccountTeam;
  draft: InviteDraft;
  busy: string | null;
  error: string | null;
  origin: string;
  copied: string | null;
  onDraft: (d: InviteDraft) => void;
  onInvite: () => void;
  onRevoke: (inviteId: string) => void;
  onResend: (email: string, role: AccountRole) => void;
  onRole: (profileId: string, role: AccountRole) => void;
  onRemove: (profileId: string, name: string, isMe: boolean) => void;
  onCopy: (id: string, text: string) => void;
}) {
  const { account, members, invites } = team;
  const isOwner = account.role === "owner";
  const owners = members.filter((m) => m.role === "owner").length;
  return (
    <Card className="min-w-0">
      <CardTitle action={<Badge tone={isOwner ? "info" : "neutral"}>You&apos;re {isOwner ? "an owner" : "a member"}</Badge>}>
        {account.name}
      </CardTitle>
      {error && <Notice tone="bad">{error}</Notice>}

      <ul className="divide-y divide-line">
        {members.map((m) => {
          const lastOwner = m.role === "owner" && owners === 1;
          return (
            <li key={m.profileId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-semibold">
                  {m.name || m.email} {m.isMe && <span className="font-normal text-muted">(you)</span>}
                </p>
                <p className="text-sm text-muted">
                  <span className="[overflow-wrap:anywhere]">{m.email}</span> ·{" "}
                  <span className="whitespace-nowrap">joined {dateTime(m.joinedAt).split(",")[0]}</span>
                </p>
              </div>
              {isOwner && !lastOwner ? (
                <Select
                  aria-label={`Role for ${m.name || m.email}`}
                  value={m.role}
                  disabled={busy !== null}
                  onChange={(e) => onRole(m.profileId, e.target.value as AccountRole)}
                  className="w-auto"
                >
                  <option value="owner">Owner</option>
                  <option value="member">Member</option>
                </Select>
              ) : (
                <Badge tone={m.role === "owner" ? "info" : "neutral"}>{m.role === "owner" ? "Owner" : "Member"}</Badge>
              )}
              {(isOwner || m.isMe) && !lastOwner && (
                <Button variant="ghost" className="min-h-9 px-3 text-sm" disabled={busy !== null} onClick={() => onRemove(m.profileId, m.name || m.email, m.isMe)}>
                  {m.isMe ? "Leave" : "Remove"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {invites.length > 0 && (
        <>
          <h3 className="mb-1 mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Invited</h3>
          <ul className="divide-y divide-line">
            {invites.map((i) => {
              const link = `${origin}/invite/${i.id}`;
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="break-all font-semibold">{i.email}</p>
                    <p className="text-sm text-muted">
                      {i.role === "owner" ? "Owner" : "Member"} · invited by {i.invitedBy} {relative(i.createdAt)} ·{" "}
                      {i.expired ? <span className="text-tone-bad-fg">expired</span> : `works until ${dateTime(i.expiresAt)}`}
                      {!i.expired && (i.emailSent ? " · emailed" : " · email on its way")}
                    </p>
                  </div>
                  {isOwner && (
                    <span className="flex flex-wrap gap-1">
                      <Button variant="ghost" className="min-h-9 px-3 text-sm" onClick={() => onCopy(i.id, link)}>
                        {copied === i.id ? "Copied" : "Copy link"}
                      </Button>
                      <Button variant="ghost" className="min-h-9 px-3 text-sm" disabled={busy !== null} onClick={() => onResend(i.email, i.role)}>
                        {i.expired ? "Renew" : "Resend"}
                      </Button>
                      <Button variant="ghost" className="min-h-9 px-3 text-sm" disabled={busy !== null} onClick={() => onRevoke(i.id)}>
                        Withdraw
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {isOwner ? (
        <form
          className="mt-6 grid grid-cols-1 gap-3 rounded-lg border border-line bg-sand/60 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            onInvite();
          }}
        >
          <Field label="Invite someone" htmlFor={`invite-${account.id}`} hint="They sign in with this address to join. The invite lasts 7 days.">
            <Input
              id={`invite-${account.id}`}
              type="email"
              autoComplete="off"
              placeholder="name@company.com"
              value={draft.email}
              onChange={(e) => onDraft({ ...draft, email: e.target.value })}
            />
          </Field>
          <Field label="Role" htmlFor={`role-${account.id}`}>
            <Select id={`role-${account.id}`} value={draft.role} onChange={(e) => onDraft({ ...draft, role: e.target.value as AccountRole })}>
              <option value="member">Member</option>
              <option value="owner">Owner</option>
            </Select>
          </Field>
          <Button type="submit" disabled={busy !== null || !draft.email.trim()}>
            {busy === `invite:${account.id}` ? "Inviting…" : "Send invite"}
          </Button>
          <p className="text-sm text-muted sm:col-span-3">
            <strong>Members</strong> {ROLE_HELP.member}. <strong>Owners</strong> {ROLE_HELP.owner}.
          </p>
        </form>
      ) : (
        <p className="mt-4 text-sm text-muted">Only an owner can invite people or change roles.</p>
      )}
    </Card>
  );
}
