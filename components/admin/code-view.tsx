import { Fragment, type ReactNode } from "react";
import { Badge, Button, Card, CardTitle, Input, Notice, TextArea } from "@/components/ui";
import { TierBadge } from "@/components/ui/risk";
import { commentableLines, folderOf, parsePatch, type DiffRow } from "@/lib/diff";
import { relative } from "@/lib/format";
import type { CodeFile, CodeSnapshot, Finding, LineComment, RepoFile } from "@/lib/models";

export type CodeTab = "changes" | "browse";
export type FileMode = "diff" | "full";
export interface CommentDraft {
  path: string;
  line: number;
  text: string;
}

const MAX_LISTED = 400;

/**
 * The customer's code, as the worker captured it at the analysed commit: every changed file's diff (riskiest first),
 * the full text of the risky ones, and any other file in the repository on request. Reviewers comment on lines of
 * the diff; the comments go to GitHub with the decision.
 */
export function CodeView({
  code,
  findings,
  tab,
  collapsed,
  modes,
  comments,
  draft,
  filter,
  openPath,
  openFile,
  fileError,
  onTab,
  onToggle,
  onMode,
  onStartComment,
  onDraft,
  onSaveComment,
  onCancelComment,
  onRemoveComment,
  onFilter,
  onOpen,
  onCloseFile,
}: {
  code: CodeSnapshot | null;
  findings: Finding[];
  tab: CodeTab;
  collapsed: Record<string, boolean>;
  modes: Record<string, FileMode>;
  comments: LineComment[];
  draft: CommentDraft | null;
  filter: string;
  openPath: string | null;
  openFile: RepoFile | null;
  fileError: string | null;
  onTab: (t: CodeTab) => void;
  onToggle: (path: string) => void;
  onMode: (path: string, m: FileMode) => void;
  onStartComment: (path: string, line: number) => void;
  onDraft: (text: string) => void;
  onSaveComment: () => void;
  onCancelComment: () => void;
  onRemoveComment: (index: number) => void;
  onFilter: (v: string) => void;
  onOpen: (path: string) => void;
  onCloseFile: () => void;
}) {
  if (!code) {
    return (
      <Card>
        <CardTitle>Code</CardTitle>
        <p className="text-muted">
          No code was captured for this pull request. It was analysed before the code view existed: push a commit (or
          re-run the Rhino Gate check on GitHub) and the worker captures it.
        </p>
      </Card>
    );
  }
  const changed = new Set(code.files.map((f) => f.path));
  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <span className="text-sm text-muted">
            commit <span className="font-mono">{code.headSha.slice(0, 7)}</span> · captured {relative(code.capturedAt)}
          </span>
        }
      >
        Code
      </CardTitle>
      <div role="tablist" className="mb-4 flex gap-1 border-b border-line">
        <TabButton active={tab === "changes"} onClick={() => onTab("changes")}>
          Changes <Badge className="ml-1">{code.files.length}</Badge>
        </TabButton>
        <TabButton active={tab === "browse"} onClick={() => onTab("browse")}>
          Browse the repository <Badge className="ml-1">{code.tree.length}</Badge>
        </TabButton>
      </div>

      {tab === "changes" ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Riskiest files first. Click a line number in a diff to comment on that line; comments are posted on GitHub
            with your decision. Secrets Rhino Gate recognises are hidden.
          </p>
          {code.files.map((f) => (
            <ChangedFileView
              key={f.path}
              file={f}
              findings={findings.filter((x) => x.path === f.path && !x.dismissed)}
              collapsed={!!collapsed[f.path]}
              mode={modes[f.path] ?? "diff"}
              comments={comments.map((c, i) => ({ ...c, index: i })).filter((c) => c.path === f.path)}
              draft={draft?.path === f.path ? draft : null}
              onToggle={() => onToggle(f.path)}
              onMode={(m) => onMode(f.path, m)}
              onStartComment={(line) => onStartComment(f.path, line)}
              onDraft={onDraft}
              onSaveComment={onSaveComment}
              onCancelComment={onCancelComment}
              onRemoveComment={onRemoveComment}
            />
          ))}
        </div>
      ) : (
        <Browser
          tree={code.tree}
          truncated={code.treeTruncated}
          changed={changed}
          filter={filter}
          openPath={openPath}
          openFile={openFile}
          fileError={fileError}
          findings={findings}
          onFilter={onFilter}
          onOpen={onOpen}
          onCloseFile={onCloseFile}
        />
      )}
    </Card>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`-mb-px inline-flex min-h-10 items-center border-b-2 px-3 text-sm font-semibold ${
        active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

const STATUS_LABEL: Record<string, string> = { added: "new", removed: "deleted", renamed: "renamed", modified: "changed" };

function ChangedFileView({
  file,
  findings,
  collapsed,
  mode,
  comments,
  draft,
  onToggle,
  onMode,
  onStartComment,
  onDraft,
  onSaveComment,
  onCancelComment,
  onRemoveComment,
}: {
  file: CodeFile;
  findings: Finding[];
  collapsed: boolean;
  mode: FileMode;
  comments: (LineComment & { index: number })[];
  draft: CommentDraft | null;
  onToggle: () => void;
  onMode: (m: FileMode) => void;
  onStartComment: (line: number) => void;
  onDraft: (text: string) => void;
  onSaveComment: () => void;
  onCancelComment: () => void;
  onRemoveComment: (index: number) => void;
}) {
  const hasFull = file.content !== null;
  const rows = parsePatch(file.patch);
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-line-strong">
      <header className="flex flex-wrap items-center gap-2 bg-sand px-3 py-2">
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} className="flex w-full min-w-0 items-center gap-2 text-left sm:w-auto sm:flex-1">
          <span aria-hidden className="text-muted">
            {collapsed ? "▸" : "▾"}
          </span>
          <span className="min-w-0 break-words font-mono text-sm font-semibold [overflow-wrap:anywhere]">{file.path}</span>
        </button>
        <TierBadge tier={file.risk} />
        <span className="text-xs text-muted">
          {STATUS_LABEL[file.status] ?? file.status} · <span className="text-tone-good-fg">+{file.additions}</span>{" "}
          <span className="text-tone-bad-fg">−{file.deletions}</span>
          {findings.length > 0 && ` · ${findings.length} finding${findings.length > 1 ? "s" : ""}`}
          {comments.length > 0 && ` · ${comments.length} comment${comments.length > 1 ? "s" : ""}`}
        </span>
        {hasFull && !collapsed && (
          <span className="flex gap-1">
            <Button variant={mode === "diff" ? "secondary" : "ghost"} className="min-h-8 px-2 text-xs" onClick={() => onMode("diff")}>
              Diff
            </Button>
            <Button variant={mode === "full" ? "secondary" : "ghost"} className="min-h-8 px-2 text-xs" onClick={() => onMode("full")}>
              Whole file
            </Button>
          </span>
        )}
      </header>
      {!collapsed && (
        <>
          {file.reasons.length > 0 && <p className="border-t border-line px-3 py-1.5 text-xs text-muted">Risky because: {file.reasons.join(" · ")}</p>}
          {file.previousPath && <p className="border-t border-line px-3 py-1.5 text-xs text-muted">Renamed from {file.previousPath}</p>}
          {mode === "full" && file.content !== null ? (
            <FileLines content={file.content} findings={findings} changedLines={commentableLines(file.patch)} />
          ) : rows.length === 0 ? (
            <p className="border-t border-line px-3 py-3 text-sm text-muted">
              {file.status === "removed" ? "The file was deleted." : "GitHub doesn't show a diff for this file (binary or too large)."}
            </p>
          ) : (
            <DiffTable
              rows={rows}
              findings={findings}
              comments={comments}
              draft={draft}
              onStartComment={onStartComment}
              onDraft={onDraft}
              onSaveComment={onSaveComment}
              onCancelComment={onCancelComment}
              onRemoveComment={onRemoveComment}
            />
          )}
        </>
      )}
    </section>
  );
}

const ROW_TONE: Record<"add" | "del" | "ctx", string> = {
  add: "bg-tone-good-bg/60",
  del: "bg-tone-bad-bg/60",
  ctx: "",
};

function DiffTable({
  rows,
  findings,
  comments,
  draft,
  onStartComment,
  onDraft,
  onSaveComment,
  onCancelComment,
  onRemoveComment,
}: {
  rows: DiffRow[];
  findings: Finding[];
  comments: (LineComment & { index: number })[];
  draft: CommentDraft | null;
  onStartComment: (line: number) => void;
  onDraft: (text: string) => void;
  onSaveComment: () => void;
  onCancelComment: () => void;
  onRemoveComment: (index: number) => void;
}) {
  return (
    <div className="overflow-x-auto border-t border-line">
      <table className="w-full border-collapse font-mono text-[13px] leading-5">
        <tbody>
          {rows.map((r, i) => {
            if (r.kind === "hunk") {
              return (
                <tr key={i} className="bg-tone-info-bg/50 text-tone-info-fg">
                  <td colSpan={4} className="whitespace-pre px-3 py-1">
                    {r.text}
                  </td>
                </tr>
              );
            }
            const lineFindings = r.newLine === null ? [] : findings.filter((f) => f.line === r.newLine);
            const lineComments = r.newLine === null ? [] : comments.filter((c) => c.line === r.newLine);
            const drafting = draft !== null && r.newLine !== null && draft.line === r.newLine;
            return (
              <Fragment key={i}>
                <tr className={ROW_TONE[r.kind]}>
                  <td className="w-10 select-none px-2 text-right text-muted">{r.oldLine ?? ""}</td>
                  <td className="w-10 select-none px-0 text-right">
                    {r.newLine !== null ? (
                      <button
                        type="button"
                        onClick={() => onStartComment(r.newLine as number)}
                        title="Comment on this line"
                        className="w-full px-2 text-right text-muted hover:bg-ochre/30 hover:text-ink"
                      >
                        {r.newLine}
                      </button>
                    ) : null}
                  </td>
                  <td className="w-4 select-none text-center text-muted">{r.kind === "add" ? "+" : r.kind === "del" ? "−" : ""}</td>
                  <td className="whitespace-pre pr-3">{r.text}</td>
                </tr>
                {lineFindings.map((f) => (
                  <Annotation key={f.id} tone="warn">
                    <strong>{f.title}</strong> {f.detail && <span className="text-muted">· {f.detail}</span>}
                  </Annotation>
                ))}
                {lineComments.map((c) => (
                  <Annotation key={c.index} tone="info">
                    <span className="whitespace-pre-wrap">{c.body}</span>{" "}
                    <button type="button" onClick={() => onRemoveComment(c.index)} className="ml-2 text-xs font-semibold underline">
                      Remove
                    </button>
                  </Annotation>
                ))}
                {drafting && (
                  <tr>
                    <td colSpan={4} className="bg-white px-3 py-2 font-sans">
                      <form
                        className="flex flex-col gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          onSaveComment();
                        }}
                      >
                        <TextArea
                          autoFocus
                          rows={3}
                          value={draft.text}
                          onChange={(e) => onDraft(e.target.value)}
                          placeholder={`Comment on line ${draft.line}. Posted on GitHub with your decision.`}
                          aria-label={`Comment on line ${draft.line}`}
                        />
                        <span className="flex gap-2">
                          <Button type="submit" className="min-h-9" disabled={!draft.text.trim()}>
                            Add comment
                          </Button>
                          <Button type="button" variant="ghost" className="min-h-9" onClick={onCancelComment}>
                            Cancel
                          </Button>
                        </span>
                      </form>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Annotation({ tone, children }: { tone: "warn" | "info"; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={4} className={`px-3 py-1.5 font-sans text-sm ${tone === "warn" ? "bg-tone-warn-bg text-tone-warn-fg" : "bg-tone-info-bg text-tone-info-fg"}`}>
        {children}
      </td>
    </tr>
  );
}

/** A whole file with line numbers. Lines the pull request changed or shows are marked. */
function FileLines({ content, findings, changedLines }: { content: string; findings: Finding[]; changedLines?: Set<number> }) {
  const lines = content.replace(/\n$/, "").split("\n");
  return (
    <div className="max-h-[70vh] overflow-auto border-t border-line">
      <table className="w-full border-collapse font-mono text-[13px] leading-5">
        <tbody>
          {lines.map((text, i) => {
            const n = i + 1;
            const lineFindings = findings.filter((f) => f.line === n);
            return (
              <Fragment key={n}>
                <tr className={changedLines?.has(n) ? "bg-tone-good-bg/40" : ""}>
                  <td className="w-12 select-none px-2 text-right text-muted">{n}</td>
                  <td className="whitespace-pre pr-3">{text}</td>
                </tr>
                {lineFindings.map((f) => (
                  <Annotation key={f.id} tone="warn">
                    <strong>{f.title}</strong>
                  </Annotation>
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const FILE_MESSAGES: Record<RepoFile["status"], string> = {
  pending: "Fetching from GitHub…",
  ready: "",
  missing: "This file isn't in the repository at this commit.",
  binary: "This is a binary file (an image or similar), so there's nothing to read here.",
  too_large: "This file is too large to show (over 300 KB).",
  failed: "GitHub didn't return this file. Try again in a minute.",
};

function Browser({
  tree,
  truncated,
  changed,
  filter,
  openPath,
  openFile,
  fileError,
  findings,
  onFilter,
  onOpen,
  onCloseFile,
}: {
  tree: string[];
  truncated: boolean;
  changed: Set<string>;
  filter: string;
  openPath: string | null;
  openFile: RepoFile | null;
  fileError: string | null;
  findings: Finding[];
  onFilter: (v: string) => void;
  onOpen: (path: string) => void;
  onCloseFile: () => void;
}) {
  const q = filter.trim().toLowerCase();
  const matches = q ? tree.filter((p) => p.toLowerCase().includes(q)) : tree;
  const shown = matches.slice(0, MAX_LISTED);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
      <div className="flex min-w-0 flex-col gap-2">
        <Input value={filter} onChange={(e) => onFilter(e.target.value)} placeholder="Filter files, e.g. auth or .sql" aria-label="Filter files" />
        <p className="text-xs text-muted">
          {matches.length} file{matches.length === 1 ? "" : "s"}
          {matches.length > shown.length && `, first ${shown.length} shown: filter to narrow`}
          {truncated && ". The repository is very large, so this list may be incomplete"}
        </p>
        <ul className="max-h-[60vh] overflow-auto rounded-lg border border-line font-mono text-[13px]">
          {shown.map((p, i) => {
            const folder = folderOf(p);
            const newFolder = !q && folder !== folderOf(shown[i - 1] ?? "");
            return (
              <Fragment key={p}>
                {newFolder && folder && <li className="bg-sand px-2 py-1 text-xs font-semibold text-muted">{folder}/</li>}
                <li>
                  <button
                    type="button"
                    onClick={() => onOpen(p)}
                    aria-current={openPath === p}
                    className={`flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-tone-neutral-bg ${openPath === p ? "bg-tone-info-bg" : ""}`}
                  >
                    <span className="min-w-0 break-all">{q ? p : p.slice(folder ? folder.length + 1 : 0)}</span>
                    {changed.has(p) && <Badge tone="warn">changed</Badge>}
                  </button>
                </li>
              </Fragment>
            );
          })}
        </ul>
      </div>
      <div className="min-w-0">
        {fileError && <Notice tone="bad">{fileError}</Notice>}
        {!openPath ? (
          <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-muted">
            Open any file to read it as it is at this commit. Each file you open is recorded in the customer&apos;s audit log.
          </p>
        ) : (
          <section className="min-w-0 overflow-hidden rounded-lg border border-line-strong">
            <header className="flex items-center gap-2 bg-sand px-3 py-2">
              <span className="min-w-0 flex-1 break-all font-mono text-sm font-semibold">{openPath}</span>
              <Button variant="ghost" className="min-h-8 px-2 text-xs" onClick={onCloseFile}>
                Close
              </Button>
            </header>
            {!openFile || openFile.status !== "ready" || openFile.content === null ? (
              <p className="border-t border-line px-3 py-6 text-sm text-muted" role="status">
                {FILE_MESSAGES[openFile?.status ?? "pending"]}
              </p>
            ) : (
              <FileLines content={openFile.content} findings={findings.filter((f) => f.path === openPath)} />
            )}
          </section>
        )}
      </div>
    </div>
  );
}
