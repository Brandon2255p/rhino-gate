import Link from "next/link";
import { Badge, Button, Card, CardTitle, DefinitionList, Empty, Field, Input, LinkButton, Notice, PageHeader, Select, TextArea } from "@/components/ui";
import { PullList } from "@/components/pulls/pull-list";
import { PLANS } from "@/lib/format";
import type { BusinessProfile, BusinessScreen as Data, KnowledgeKind } from "@/lib/models";
import { BasicsFields, IntentFields, ReviewFields, StackFields, STEPS, type ProfileChange, type StepId } from "./profile-fields";

export interface KnowledgeDraft {
  id?: string;
  kind: KnowledgeKind;
  title: string;
  body: string;
}

const KINDS: Record<KnowledgeKind, string> = {
  note: "Note",
  architecture: "Architecture",
  decision: "Decision",
  link: "Link",
  contact: "Contact",
};

const STAGE: Record<BusinessProfile["stage"], string> = {
  idea: "Idea",
  building: "Building",
  live: "Live",
  scaling: "Scaling",
};

export function BusinessScreen({
  data,
  welcome,
  editing,
  draft,
  knowledgeDraft,
  repoToAdd,
  error,
  pending,
  onEdit,
  onChange,
  onSave,
  onCancel,
  onFinishSetup,
  onKnowledgeDraft,
  onSaveKnowledge,
  onDeleteKnowledge,
  onRepoToAdd,
  onAddRepo,
  onRemoveRepo,
  onDelete,
}: {
  data: Data;
  welcome: boolean;
  editing: StepId | null;
  draft: BusinessProfile;
  knowledgeDraft: KnowledgeDraft | null;
  repoToAdd: string;
  error: string | null;
  pending: boolean;
  onEdit: (s: StepId) => void;
  onChange: ProfileChange;
  onSave: () => void;
  onCancel: () => void;
  onFinishSetup: () => void;
  onKnowledgeDraft: (d: KnowledgeDraft | null) => void;
  onSaveKnowledge: () => void;
  onDeleteKnowledge: (id: string) => void;
  onRepoToAdd: (id: string) => void;
  onAddRepo: () => void;
  onRemoveRepo: (id: string) => void;
  onDelete: () => void;
}) {
  const b = data.business;
  const groups: { id: StepId; items: { term: string; value: React.ReactNode }[] }[] = [
    {
      id: "basics",
      items: [
        { term: "Name", value: b.name },
        { term: "Website", value: b.website },
        { term: "Stage", value: STAGE[b.stage] },
      ],
    },
    {
      id: "intent",
      items: [
        { term: "What it does", value: b.intent },
        { term: "Who uses it", value: b.customers },
      ],
    },
    {
      id: "stack",
      items: [
        { term: "Framework", value: b.framework },
        { term: "Hosting", value: b.hosting },
        { term: "Database", value: b.database },
        { term: "Sign-in", value: b.authProvider },
        { term: "Payments", value: b.paymentsProvider },
        { term: "AI tools", value: b.aiTools.join(", ") },
        { term: "Personal data", value: b.dataHeld },
      ],
    },
    {
      id: "reviews",
      items: [
        { term: "Review window", value: `${b.slaHours} hours` },
        { term: "When it passes", value: b.slaFallback === "keep_holding" ? "Keep holding" : "Release, review after merge" },
      ],
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={data.account.name}
        title={b.name}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{PLANS[b.plan].label} plan</Badge>
            <Badge>{STAGE[b.stage]}</Badge>
          </div>
        }
      >
        {PLANS[b.plan].blurb}.{" "}
        <Link href="/what-you-get" className="font-semibold text-ink underline underline-offset-2">
          What each plan does
        </Link>
      </PageHeader>

      {welcome && (
        <Notice tone="good" title={`${b.name} is set up`}>
          Next, add its repositories below (or{" "}
          <Link href="/app/connect" className="font-semibold underline underline-offset-2">
            connect GitHub
          </Link>{" "}
          first). Add notes to the knowledge base whenever something would help a reviewer.
        </Notice>
      )}
      {!b.onboardedAt && (
        <Notice tone="warn" title="Setup isn't finished">
          Fill in what you can below, then{" "}
          <button type="button" onClick={onFinishSetup} className="font-semibold underline underline-offset-2">
            mark setup as done
          </button>
          .
        </Notice>
      )}
      {error && <Notice tone="bad">{error}</Notice>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Review context</CardTitle>
            <p className="-mt-2 mb-5 text-sm text-muted">Every reviewer (and the AI first draft) reads this before looking at a change.</p>
            <div className="flex flex-col divide-y divide-line">
              {groups.map((g) => {
                const step = STEPS.find((s) => s.id === g.id)!;
                return (
                  <section key={g.id} className="py-5 first:pt-0 last:pb-0" aria-labelledby={`g-${g.id}`}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 id={`g-${g.id}`} className="font-semibold">
                        {step.title}
                      </h3>
                      {editing !== g.id && (
                        <Button variant="ghost" onClick={() => onEdit(g.id)} disabled={editing !== null}>
                          Edit
                        </Button>
                      )}
                    </div>
                    {editing === g.id ? (
                      <form
                        className="flex flex-col gap-5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          onSave();
                        }}
                      >
                        {g.id === "basics" && <BasicsFields p={draft} on={onChange} />}
                        {g.id === "intent" && <IntentFields p={draft} on={onChange} />}
                        {g.id === "stack" && <StackFields p={draft} on={onChange} />}
                        {g.id === "reviews" && <ReviewFields p={draft} on={onChange} />}
                        <div className="flex gap-2">
                          <Button type="submit" disabled={pending}>
                            {pending ? "Saving…" : "Save"}
                          </Button>
                          <Button variant="secondary" onClick={onCancel} disabled={pending}>
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <DefinitionList items={g.items} />
                    )}
                  </section>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardTitle
              action={
                !knowledgeDraft && (
                  <Button variant="secondary" onClick={() => onKnowledgeDraft({ kind: "note", title: "", body: "" })}>
                    Add a note
                  </Button>
                )
              }
            >
              Knowledge base
            </CardTitle>
            <p className="-mt-2 mb-5 text-sm text-muted">
              Anything a reviewer should know: how data flows, decisions you&apos;ve made, rules that must never break, who to call.
            </p>
            {knowledgeDraft && (
              <form
                className="mb-6 flex flex-col gap-4 rounded-lg border border-line-strong bg-sand/40 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveKnowledge();
                }}
              >
                <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
                  <Field label="Kind" htmlFor="k-kind">
                    <Select id="k-kind" value={knowledgeDraft.kind} onChange={(e) => onKnowledgeDraft({ ...knowledgeDraft, kind: e.target.value as KnowledgeKind })}>
                      {Object.entries(KINDS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Title" htmlFor="k-title">
                    <Input id="k-title" required value={knowledgeDraft.title} onChange={(e) => onKnowledgeDraft({ ...knowledgeDraft, title: e.target.value })} />
                  </Field>
                </div>
                <Field label="Details" htmlFor="k-body">
                  <TextArea id="k-body" rows={5} value={knowledgeDraft.body} onChange={(e) => onKnowledgeDraft({ ...knowledgeDraft, body: e.target.value })} />
                </Field>
                <div className="flex gap-2">
                  <Button type="submit" disabled={pending || !knowledgeDraft.title.trim()}>
                    {pending ? "Saving…" : "Save note"}
                  </Button>
                  <Button variant="secondary" onClick={() => onKnowledgeDraft(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
            {data.knowledge.length === 0 && !knowledgeDraft ? (
              <Empty title="No notes yet">Start with one line on the riskiest part of the app, e.g. “Never store card numbers.”</Empty>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {data.knowledge.map((k) => (
                  <li key={k.id} className="py-4 first:pt-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge>{KINDS[k.kind]}</Badge>
                        <h3 className="font-semibold">{k.title}</h3>
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" onClick={() => onKnowledgeDraft({ id: k.id, kind: k.kind, title: k.title, body: k.body })}>
                          Edit
                        </Button>
                        <Button variant="ghost" onClick={() => onDeleteKnowledge(k.id)} aria-label={`Delete ${k.title}`}>
                          Delete
                        </Button>
                      </div>
                    </div>
                    {k.body && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{k.body}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Repositories</CardTitle>
            {data.repos.length === 0 ? (
              <p className="mb-4 text-sm text-muted">No repositories in this business yet.</p>
            ) : (
              <ul className="mb-5 flex flex-col gap-2">
                {data.repos.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2">
                    <span className="min-w-0 truncate font-mono text-sm">{r.fullName}</span>
                    <Button variant="ghost" onClick={() => onRemoveRepo(r.id)} aria-label={`Remove ${r.fullName}`} className="min-h-9 px-2">
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {data.availableRepos.length > 0 ? (
              <form
                className="flex flex-col gap-2 sm:flex-row sm:items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  onAddRepo();
                }}
              >
                <div className="flex-1">
                  <Field label="Add a connected repository" htmlFor="repo-add">
                    <Select id="repo-add" value={repoToAdd} onChange={(e) => onRepoToAdd(e.target.value)}>
                      <option value="">Choose…</option>
                      {data.availableRepos.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.fullName}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Button type="submit" variant="secondary" disabled={!repoToAdd || pending}>
                  Add
                </Button>
              </form>
            ) : (
              <p className="text-sm text-muted">
                To add more, install the GitHub App on them in{" "}
                <Link href="/app/connect" className="font-semibold text-ink underline underline-offset-2">
                  GitHub &amp; repos
                </Link>
                .
              </p>
            )}
          </Card>

          <Card>
            <CardTitle>Pull requests</CardTitle>
            {data.pulls.length === 0 ? (
              <p className="text-sm text-muted">None yet. They appear here as soon as one is opened in a repository above.</p>
            ) : (
              <PullList pulls={data.pulls} hrefFor={(id) => `/app/pulls/${id}`} showBusiness={false} />
            )}
          </Card>

          <Card className="border-tone-bad-bg">
            <CardTitle>Remove this business</CardTitle>
            <p className="mb-4 text-sm text-muted">Its notes are deleted and its repositories go back to unassigned. Review history stays in your audit log.</p>
            <Button variant="danger" onClick={onDelete} disabled={pending}>
              Remove {b.name}
            </Button>
          </Card>
          <LinkButton href="/app" variant="ghost" className="self-start">
            Back to businesses
          </LinkButton>
        </div>
      </div>
    </div>
  );
}
