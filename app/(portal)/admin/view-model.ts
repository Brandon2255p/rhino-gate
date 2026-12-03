"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { NewTask } from "@/components/admin/board-screen";
import { addTask, assignTask, setTaskStatus } from "@/lib/actions/admin";
import type { BoardFilter, TaskStatus } from "@/lib/models";

export function useBoardViewModel() {
  const router = useRouter();
  const [newTask, setNewTask] = useState<NewTask | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // the worker adds tasks as pull requests arrive: keep the board fresh while it's open
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(timer);
  }, [router]);

  return {
    newTask,
    error,
    pending,
    onWho: (who: BoardFilter) => router.replace(`/admin?who=${encodeURIComponent(who)}`, { scroll: false }),
    onNewTask: setNewTask,
    onAddTask: () =>
      newTask &&
      start(async () => {
        setError(null);
        const due = newTask.dueAt ? new Date(newTask.dueAt).toISOString() : null;
        const res = await addTask(newTask.title, newTask.kind, null, due, newTask.notes, newTask.assigneeId || null);
        if (!res.ok) return setError(res.error);
        setNewTask(null);
        router.refresh();
      }),
    onMove: (taskId: string, status: TaskStatus) =>
      start(async () => {
        setError(null);
        const res = await setTaskStatus(taskId, status);
        if (!res.ok) return setError(res.error);
        router.refresh();
      }),
    onAssign: (taskId: string, profileId: string | null) =>
      start(async () => {
        setError(null);
        const res = await assignTask(taskId, profileId);
        if (!res.ok) return setError(res.error);
        router.refresh();
      }),
  };
}
