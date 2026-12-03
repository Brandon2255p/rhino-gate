import Link from "next/link";
import { Badge, Button, Card, CardTitle, Field, Input, LinkButton, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { dateTime, relative } from "@/lib/format";
import type { StaffRole, StaffRow, StaffScreen as Data } from "@/lib/models";

/** What each staff role can do, finishing "A lead/reviewer…" */
export const STAFF_ROLE_HELP: Record<StaffRole, string> = {
  lead: "sees every customer and every task, and manages the staff",
  reviewer: "sees only the customers you assign them: their pull requests, code and tasks",
};

export interface StaffDraft {
  email: string;
  role: StaffRole;
}

/**
 * Leads only: who's on Rhino Gate's staff, which customers each reviewer works on, and how much they have on.
 * Leads add people by email, set roles, assign customers and open anyone's board.
 */
export function StaffScreen({
  data,
  draft,
  busy,
  error,
  notice,
  onDraft,
  onAdd,
  onRevoke,
  onRole,
  onRemove,
  onAssign,
  onUnassign,
}: {
  data: Data;
  draft: StaffDraft;
  busy: string | null;
  error: string | null;
  notice: string | null;
  onDraft: (d: StaffDraft) => void;
  onAdd: () => void;
  onRevoke: (inviteId: string) => void;
  onRole: (profileId: string, role: StaffRole) => void;
  onRemove: (profileId: string, name: string) => void;
  onAssign: (profileId: string, accountId: string) => void;
  onUnassign: (profileId: string, accountId: string, customer: string) => void;
}) {
  const leads = data.staff.filter((s) => s.role === "lead").length;
  const overdue = data.staff.reduce((n, s) => n + s.overdue, 0);
  const uncovered = data.customers.filter((c) => !data.staff.some((s) => s.customers.some((x) => x.id === c.id)));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Staff" title="Staff">
        Only a lead adds people to the staff. A <strong>lead</strong> {STAFF_ROLE_HELP.lead}. A <strong>reviewer</strong>{" "}
        {STAFF_ROLE_HELP.reviewer}. Customers see in their audit log who was assigned to them.
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Staff" value={data.staff.length} />
        <Stat label="Unassigned tasks" value={data.unassignedTasks} tone={data.unassignedTasks ? "warn" : undefined} />
        <Stat label="Overdue tasks" value={overdue} tone={overdue ? "bad" : undefined} />
        <Stat label="Customers without a reviewer" value={uncovered.length} tone={uncovered.length ? "warn" : undefined} />
      </div>

      {notice && <Notice tone="good">{notice}</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      {data.unassignedTasks > 0 && (
        <p className="text-sm">
          {data.unassignedTasks} open task{data.unassignedTasks === 1 ? " has" : "s have"} nobody on {data.unassignedTasks === 1 ? "it" : "them"}.{" "}
          <Link className="font-semibold text-kraal underline" href="/admin?who=unassigned">
            Hand {data.unassignedTasks === 1 ? "it" : "them"} out
          </Link>
          , or assign a reviewer to the customer: they take its unassigned tasks.
        </p>
      )}

      {data.staff.map((s) => (
        <StaffCard
          key={s.profileId}
          member={s}
          customers={data.customers}
          lastLead={s.role === "lead" && leads === 1}
          busy={busy}
          onRole={(role) => onRole(s.profileId, role)}
          onRemove={() => onRemove(s.profileId, s.name)}
          onAssign={(accountId) => onAssign(s.profileId, accountId)}
          onUnassign={(accountId, name) => onUnassign(s.profileId, accountId, name)}
        />
      ))}

      <Card>
        <CardTitle>Add someone to the staff</CardTitle>
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            onAdd();
          }}
        >
          <Field
            label="Email address"
            htmlFor="staff-email"
            hint="If they already sign in to Rhino Gate, they're staff straight away. Otherwise from their first sign-in with this address, within 14 days."
          >
            <Input
              id="staff-email"
              type="email"
              autoComplete="off"
              placeholder="name@example.com"
              value={draft.email}
              onChange={(e) => onDraft({ ...draft, email: e.target.value })}
            />
          </Field>
          <Field label="Role" htmlFor="staff-role">
            <Select id="staff-role" value={draft.role} onChange={(e) => onDraft({ ...draft, role: e.target.value as StaffRole })}>
              <option value="reviewer">Reviewer</option>
              <option value="lead">Lead</option>
            </Select>
          </Field>
          <Button type="submit" disabled={busy !== null || !draft.email.trim()}>
            {busy === "add" ? "Adding…" : "Add to staff"}
          </Button>
        </form>
        <p className="mt-3 text-sm text-muted">
          Reviewers read customers&apos; code. Have them sign your confidentiality agreement before you assign them a customer.
        </p>

        {data.invites.length > 0 && (
          <>
            <h3 className="mb-1 mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Waiting for their first sign-in</h3>
            <ul className="divide-y divide-line">
              {data.invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="break-all font-semibold">{i.email}</p>
                    <p className="text-sm text-muted">
                      {i.role === "lead" ? "Lead" : "Reviewer"} · added {relative(i.createdAt)} · works until {dateTime(i.expiresAt)}
                      {i.emailSent ? " · emailed" : " · email on its way"}
                    </p>
                  </div>
                  <Button variant="ghost" className="min-h-9 px-3 text-sm" disabled={busy !== null} onClick={() => onRevoke(i.id)}>
                    Withdraw
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

function StaffCard({
  member: s,
  customers,
  lastLead,
  busy,
  onRole,
  onRemove,
  onAssign,
  onUnassign,
}: {
  member: StaffRow;
  customers: { id: string; name: string }[];
  lastLead: boolean;
  busy: string | null;
  onRole: (role: StaffRole) => void;
  onRemove: () => void;
  onAssign: (accountId: string) => void;
  onUnassign: (accountId: string, name: string) => void;
}) {
  const available = customers.filter((c) => !s.customers.some((x) => x.id === c.id));
  return (
    <Card className="min-w-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl">
            {s.name} {s.isMe && <span className="font-sans text-base font-normal text-muted">(you)</span>}
          </h2>
          <p className="text-sm text-muted">
            <span className="[overflow-wrap:anywhere]">{s.email}</span> ·{" "}
            <span className="whitespace-nowrap">on the staff since {dateTime(s.addedAt).split(",")[0]}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastLead ? (
            <Badge tone="info">Lead</Badge>
          ) : (
            <Select aria-label={`Role for ${s.name}`} value={s.role} disabled={busy !== null} onChange={(e) => onRole(e.target.value as StaffRole)} className="w-auto">
              <option value="reviewer">Reviewer</option>
              <option value="lead">Lead</option>
            </Select>
          )}
          <LinkButton href={`/admin?who=${s.isMe ? "mine" : s.profileId}`} variant="secondary" className="min-h-9 px-3 text-sm">
            {s.isMe ? "My board" : "View board"}
          </LinkButton>
        </div>
      </div>

      <dl className="mb-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Count label="To do" value={s.todo} />
        <Count label="In progress" value={s.inProgress} />
        <Count label="Overdue" value={s.overdue} bad={s.overdue > 0} />
        <Count label="Done this week" value={s.doneWeek} />
      </dl>

      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Customers</h3>
      {s.role === "lead" && (
        <p className="mb-2 text-sm text-muted">Leads see every customer. The ones listed here also send their new tasks to {s.isMe ? "you" : s.name}.</p>
      )}
      {s.customers.length === 0 ? (
        <p className="mb-3 text-sm text-muted">{s.role === "reviewer" ? "None yet: they can't see any customer until you assign one." : "None assigned."}</p>
      ) : (
        <ul className="mb-3 flex flex-wrap gap-2">
          {s.customers.map((c) => (
            <li key={c.id} className="inline-flex items-center gap-1 rounded-full border border-line bg-sand/60 py-1 pl-3 pr-1 text-sm">
              {c.name}
              <button
                type="button"
                aria-label={`Take ${s.name} off ${c.name}`}
                disabled={busy !== null}
                onClick={() => onUnassign(c.id, c.name)}
                className="inline-flex size-7 items-center justify-center rounded-full text-muted hover:bg-tone-neutral-bg hover:text-ink disabled:opacity-50"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {available.length > 0 ? (
          <Select
            aria-label={`Assign a customer to ${s.name}`}
            value=""
            disabled={busy !== null}
            onChange={(e) => e.target.value && onAssign(e.target.value)}
            className="w-auto min-w-56"
          >
            <option value="">Assign a customer…</option>
            {available.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        ) : (
          <span className="text-sm text-muted">{customers.length ? "Assigned to every customer." : "No customers yet."}</span>
        )}
        {!lastLead && (
          <Button variant="ghost" className="min-h-9 px-3 text-sm" disabled={busy !== null} onClick={onRemove}>
            Remove from staff
          </Button>
        )}
      </div>
    </Card>
  );
}

function Count({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <div className="rounded-lg bg-tone-neutral-bg/60 px-3 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className={`text-lg font-semibold ${bad ? "text-kraal" : ""}`}>{value}</dd>
    </div>
  );
}
