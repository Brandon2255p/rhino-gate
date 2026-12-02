"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { CodeTab, CommentDraft, FileMode } from "@/components/admin/code-view";
import { decide, dismissFinding, openFile as fetchFile } from "@/lib/actions/admin";
import type { CodeSnapshot, LineComment, RepoFile, ReviewDecision, ReviewScreen } from "@/lib/models";

const POLL_MS = 1500;
const POLL_TRIES = 40; // about a minute: the worker picks file requests up within a few seconds

export function useReviewViewModel(data: ReviewScreen, code: CodeSnapshot | null) {
  const router = useRouter();
  const [decision, setDecision] = useState<ReviewDecision>(data.pull.state === "open" ? "approve" : "approve_with_notes");
  const [body, setBody] = useState("");
  const [minutes, setMinutes] = useState(data.analysis?.effortMinutes ? String(data.analysis.effortMinutes) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // the code view
  const [tab, setTab] = useState<CodeTab>("changes");
  // low-risk files start folded so the risky ones are what you read first
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((code?.files ?? []).map((f) => [f.path, f.risk === "t0" || f.risk === "t1"])),
  );
  const [modes, setModes] = useState<Record<string, FileMode>>({});
  const [comments, setComments] = useState<LineComment[]>([]);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const [filter, setFilter] = useState("");
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [openFile, setOpenFile] = useState<RepoFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const poll = useRef<{ timer: ReturnType<typeof setTimeout> | null; path: string | null }>({ timer: null, path: null });

  useEffect(() => () => {
    if (poll.current.timer) clearTimeout(poll.current.timer);
  }, []);

  function stopPolling() {
    if (poll.current.timer) clearTimeout(poll.current.timer);
    poll.current = { timer: null, path: null };
  }

  async function load(path: string, tries: number) {
    const res = await fetchFile(data.pull.id, path);
    if (poll.current.path !== path) return; // another file was opened meanwhile
    if (!res.ok) {
      setFileError(res.error);
      return;
    }
    setOpenFile(res.data);
    if (res.data.status === "pending") {
      if (tries >= POLL_TRIES) return setOpenFile({ ...res.data, status: "failed" });
      poll.current.timer = setTimeout(() => void load(path, tries + 1), POLL_MS);
    }
  }

  return {
    decision,
    body,
    minutes,
    error,
    pending,
    onDecision: setDecision,
    onBody: setBody,
    onMinutes: setMinutes,
    onUseDraft: () => setBody(data.analysis?.aiDraft ?? ""),
    onSubmit: () =>
      start(async () => {
        setError(null);
        const res = await decide(data.pull.id, decision, body, minutes ? Number(minutes) : null, comments);
        if (!res.ok) return setError(res.error);
        router.push("/admin");
        router.refresh();
      }),
    onDismiss: (findingId: string) =>
      start(async () => {
        const res = await dismissFinding(findingId);
        if (!res.ok) return setError(res.error);
        router.refresh();
      }),

    code: {
      tab,
      collapsed,
      modes,
      comments,
      draft,
      filter,
      openPath,
      openFile,
      fileError,
      onTab: setTab,
      onToggle: (path: string) => setCollapsed((c) => ({ ...c, [path]: !c[path] })),
      onMode: (path: string, m: FileMode) => setModes((x) => ({ ...x, [path]: m })),
      onStartComment: (path: string, line: number) =>
        setDraft((d) => (d && d.path === path && d.line === line ? d : { path, line, text: "" })),
      onDraft: (text: string) => setDraft((d) => (d ? { ...d, text } : d)),
      onSaveComment: () => {
        if (!draft || !draft.text.trim()) return;
        setComments((c) => [...c, { path: draft.path, line: draft.line, body: draft.text.trim() }]);
        setDraft(null);
      },
      onCancelComment: () => setDraft(null),
      onRemoveComment: (index: number) => setComments((c) => c.filter((_, i) => i !== index)),
      onFilter: setFilter,
      onOpen: (path: string) => {
        stopPolling();
        poll.current.path = path;
        setOpenPath(path);
        setOpenFile(null);
        setFileError(null);
        void load(path, 0);
      },
      onCloseFile: () => {
        stopPolling();
        setOpenPath(null);
        setOpenFile(null);
        setFileError(null);
      },
    },
  };
}
