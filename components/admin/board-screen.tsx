import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, TextArea } from "@/components/ui";
import { TierBadge } from "@/components/ui/risk";
import { eligibleStaff, filterTasks } from "@/lib/board";
import { TASK_KINDS, isOverdue, relative } from "@/lib/format";
import type { BoardFilter, BoardScreen as Data, StaffMember, Task, TaskKind, TaskStatus } from "@/lib/models";

const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: "todo", title: "To do" },
  { status: "in_progress", title: "In progress" },
  { status: "done", title: "Done (last 7 days)" },
];

export interface NewTask {
  title: string;
  kind: TaskKind;
  dueAt: string;
  notes: string;
  /** "" lets the database pick (the customer's reviewer, or you) */
  assigneeId: string;
}

export function BoardScreen({
  data,
  who,
  newTask,
  error,
  pending,
  onWho,
  onNewTask,
  onAddTask,
  onMove,
  onAssign,
}: {
  data: Data;
  who: BoardFilter;
  newTask: NewTask | null;
  error: string | null;
  pending: boolean;
  onWho: (who: BoardFilter) => void;
  onNewTask: (t: NewTask | null) => void;
  onAddTask: () => void;
  onMove: (taskId: string, status: TaskStatus) => void;
  onAssign: (taskId: string, profileId: string | null) => void;
}) {
  const { stats, isLead, meId, staff } = data;
  const person = staff.find((m) => m.profileId === who && m.profileId !== meId);
  const shown = filterTasks(data.tasks, who, meId);
  const unassigned = data.tasks.filter((t) => !t.assigneeId && t.status !== "done").length;
  const title = person ? `${person.name}'s board` : who === "mine" ? "My tasks" : who === "unassigned" ? "Unassigned tasks" : "Task board";
  const selected = person || ["all", "mine", "unassigned"].includes(who) ? who : "all";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Staff"
        title={title}
        action={!newTask && <Button onClick={() => onNewTask({ title: "", kind: "follow_up", dueAt: "", notes: "", assigneeId: "" })}>Add a task</Button>}
      >
        {isLead
          ? "Held reviews, critical findings and follow-ups across every customer, most urgent first."
          : "Held reviews, critical findings and follow-ups for the customers assigned to you, most urgent first."}
      </PageHeader>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <Field label="Showing" htmlFor="board-who">
          <Select id="board-who" value={selected} onChange={(e) => onWho(e.target.value)} className="min-w-56">
            <option value="mine">My tasks</option>
            <option value="all">{isLead ? "Everyone's tasks" : "All my customers' tasks"}</option>
            {isLead && <option value="unassigned">Unassigned{unassigned ? ` (${unassigned})` : ""}</option>}
            {isLead &&
              staff
                .filter((m) => m.profileId !== meId)
                .map((m) => (
                  <option key={m.profileId} value={m.profileId}>
                    {m.name}
                    {m.role === "lead" ? " (lead)" : ""}
                  </option>
                ))}
          </Select>
        </Field>
        {isLead && unassigned > 0 && who !== "unassigned" && (
          <p className="pb-2.5 text-sm text-muted">
            {unassigned} open task{unassigned === 1 ? " has" : "s have"} nobody on {unassigned === 1 ? "it" : "them"}.{" "}
            <button type="button" className="font-semibold text-kraal underline" onClick={() => onWho("unassigned")}>
              Hand {unassigned === 1 ? "it" : "them"} out
            </button>
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Held for review" value={stats.held} tone={stats.held ? "warn" : undefined} />
        <Stat label="Past review window" value={stats.overdue} tone={stats.overdue ? "bad" : undefined} />
        <Stat label="Due today" value={stats.dueToday} />
        <Stat label="Customers" value={stats.customers} />
        <Stat label="Businesses" value={stats.businesses} />
      </div>

      {error && <Notice tone="bad">{error}</Notice>}

      {newTask && (
        <Card>
          <form
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_11rem_14rem_12rem]"
            onSubmit={(e) => {
              e.preventDefault();
              onAddTask();
            }}
          >
            <Field label="Task" htmlFor="t-title">
              <Input id="t-title" required value={newTask.title} onChange={(e) => onNewTask({ ...newTask, title: e.target.value })} />
            </Field>
            <Field label="Kind" htmlFor="t-kind">
              <Select id="t-kind" value={newTask.kind} onChange={(e) => onNewTask({ ...newTask, kind: e.target.value as TaskKind })}>
                <option value="follow_up">Follow-up</option>
                <option value="onboarding">Onboarding</option>
              </Select>
            </Field>
            <Field label="Due" htmlFor="t-due">
              <Input id="t-due" type="datetime-local" value={newTask.dueAt} onChange={(e) => onNewTask({ ...newTask, dueAt: e.target.value })} />
            </Field>
            {isLead && (
              <Field label="Who does it" htmlFor="t-who">
                <Select id="t-who" value={newTask.assigneeId} onChange={(e) => onNewTask({ ...newTask, assigneeId: e.target.value })}>
                  <option value="">Me</option>
                  {staff
                    .filter((m) => m.profileId !== meId)
                    .map((m) => (
                      <option key={m.profileId} value={m.profileId}>
                        {m.name}
                      </option>
                    ))}
                </Select>
              </Field>
            )}
            <div className="sm:col-span-full">
              <Field label="Notes" htmlFor="t-notes">
                <TextArea id="t-notes" rows={2} value={newTask.notes} onChange={(e) => onNewTask({ ...newTask, notes: e.target.value })} />
              </Field>
            </div>
            <div className="flex gap-2 sm:col-span-full">
              <Button type="submit" disabled={pending || !newTask.title.trim()}>
                Add task
              </Button>
              <Button variant="secondary" onClick={() => onNewTask(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const tasks = shown.filter((t) => t.status === col.status);
          return (
            <section key={col.status} aria-labelledby={`col-${col.status}`} className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-tone-neutral-bg/60 p-3">
              <h2 id={`col-${col.status}`} className="flex items-center justify-between px-1 font-semibold">
                {col.title} <span className="text-sm text-muted">{tasks.length}</span>
              </h2>
              {tasks.length === 0 && <p className="px-1 pb-2 text-sm text-muted">Nothing here.</p>}
              {tasks.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  pending={pending}
                  meId={meId}
                  staff={isLead ? eligibleStaff(staff, t.accountId) : null}
                  onMove={onMove}
                  onAssign={onAssign}
                />
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TaskCard({
  task: t,
  pending,
  meId,
  staff,
  onMove,
  onAssign,
}: {
  task: Task;
  pending: boolean;
  meId: string;
  /** leads: who the task can go to; reviewers: null */
  staff: StaffMember[] | null;
  onMove: (id: string, s: TaskStatus) => void;
  onAssign: (id: string, profileId: string | null) => void;
}) {
  const overdue = t.status !== "done" && isOverdue(t.dueAt);
  return (
    <article className={`flex flex-col gap-2 rounded-lg border bg-paper p-3 ${t.priority === 0 && t.status !== "done" ? "border-kraal" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={t.kind === "critical" ? "critical" : t.kind === "review" ? "warn" : "neutral"}>{TASK_KINDS[t.kind]}</Badge>
        {t.riskTier && <TierBadge tier={t.riskTier} />}
      </div>
      <h3 className="font-semibold leading-snug">{t.title}</h3>
      <p className="text-sm text-muted">
        {[t.accountName, t.businessName].filter(Boolean).join(" · ")}
        {t.effortMinutes ? ` · ~${t.effortMinutes} min` : ""}
      </p>
      {t.notes && <p className="line-clamp-3 text-sm">{t.notes}</p>}
      {staff && t.status !== "done" ? (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`who-${t.id}`} className="text-muted">
            Who
          </label>
          <Select
            id={`who-${t.id}`}
            value={t.assigneeId ?? ""}
            disabled={pending}
            onChange={(e) => onAssign(t.id, e.target.value || null)}
            className="min-h-9 w-auto min-w-0 flex-1 py-1 text-sm"
          >
            <option value="">Unassigned</option>
            {t.assigneeId && !staff.some((m) => m.profileId === t.assigneeId) && <option value={t.assigneeId}>{t.assigneeName}</option>}
            {staff.map((m) => (
              <option key={m.profileId} value={m.profileId}>
                {m.profileId === meId ? `${m.name} (me)` : m.name}
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <p className="text-sm text-muted">
          {t.status === "done"
            ? `Done by ${t.assigneeId === meId ? "you" : (t.assigneeName ?? "someone")}`
            : t.assigneeId === meId
              ? "Yours"
              : t.assigneeName
                ? `With ${t.assigneeName}`
                : "Unassigned"}
        </p>
      )}
      {t.dueAt && t.status !== "done" && (
        <p className={`text-sm ${overdue ? "font-semibold text-kraal" : "text-muted"}`}>{overdue ? `Overdue, ${relative(t.dueAt)}` : `Due ${relative(t.dueAt)}`}</p>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        {t.pullRequestId && t.status !== "done" && (
          <Link href={`/admin/reviews/${t.pullRequestId}`} className="inline-flex min-h-9 items-center rounded-lg bg-kraal px-3 text-sm font-semibold text-white hover:bg-kraal-dark">
            Open review
          </Link>
        )}
        {!staff && t.assigneeId !== meId && t.status !== "done" && (
          <Button variant="secondary" className="min-h-9 px-3" disabled={pending} onClick={() => onAssign(t.id, meId)}>
            Take it
          </Button>
        )}
        {t.status === "todo" && (
          <Button variant="secondary" className="min-h-9 px-3" disabled={pending} onClick={() => onMove(t.id, "in_progress")}>
            Start
          </Button>
        )}
        {t.status !== "done" && (
          <Button variant="ghost" className="min-h-9 px-3" disabled={pending} onClick={() => onMove(t.id, "done")}>
            Done
          </Button>
        )}
        {t.status === "done" && (
          <Button variant="ghost" className="min-h-9 px-3" disabled={pending} onClick={() => onMove(t.id, "todo")}>
            Reopen
          </Button>
        )}
      </div>
    </article>
  );
}
