import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, TextArea } from "@/components/ui";
import { TierBadge } from "@/components/ui/risk";
import { TASK_KINDS, isOverdue, relative } from "@/lib/format";
import type { BoardScreen as Data, Task, TaskKind, TaskStatus } from "@/lib/models";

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
}

export function BoardScreen({
  data,
  newTask,
  error,
  pending,
  onNewTask,
  onAddTask,
  onMove,
}: {
  data: Data;
  newTask: NewTask | null;
  error: string | null;
  pending: boolean;
  onNewTask: (t: NewTask | null) => void;
  onAddTask: () => void;
  onMove: (taskId: string, status: TaskStatus) => void;
}) {
  const { stats } = data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Staff"
        title="Task board"
        action={!newTask && <Button onClick={() => onNewTask({ title: "", kind: "follow_up", dueAt: "", notes: "" })}>Add a task</Button>}
      >
        Held reviews, critical findings and follow-ups across every customer, most urgent first.
      </PageHeader>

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
            className="grid gap-4 sm:grid-cols-[1fr_12rem_14rem]"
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
            <div className="sm:col-span-3">
              <Field label="Notes" htmlFor="t-notes">
                <TextArea id="t-notes" rows={2} value={newTask.notes} onChange={(e) => onNewTask({ ...newTask, notes: e.target.value })} />
              </Field>
            </div>
            <div className="flex gap-2 sm:col-span-3">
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
          const tasks = data.tasks.filter((t) => t.status === col.status);
          return (
            <section key={col.status} aria-labelledby={`col-${col.status}`} className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-tone-neutral-bg/60 p-3">
              <h2 id={`col-${col.status}`} className="flex items-center justify-between px-1 font-semibold">
                {col.title} <span className="text-sm text-muted">{tasks.length}</span>
              </h2>
              {tasks.length === 0 && <p className="px-1 pb-2 text-sm text-muted">Nothing here.</p>}
              {tasks.map((t) => (
                <TaskCard key={t.id} task={t} pending={pending} onMove={onMove} />
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TaskCard({ task: t, pending, onMove }: { task: Task; pending: boolean; onMove: (id: string, s: TaskStatus) => void }) {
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
      {t.dueAt && t.status !== "done" && (
        <p className={`text-sm ${overdue ? "font-semibold text-kraal" : "text-muted"}`}>{overdue ? `Overdue, ${relative(t.dueAt)}` : `Due ${relative(t.dueAt)}`}</p>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        {t.pullRequestId && t.status !== "done" && (
          <Link href={`/admin/reviews/${t.pullRequestId}`} className="inline-flex min-h-9 items-center rounded-lg bg-kraal px-3 text-sm font-semibold text-white hover:bg-kraal-dark">
            Open review
          </Link>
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
