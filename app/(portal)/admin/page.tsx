import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { BoardView } from "./view";

export const metadata: Metadata = { title: "Task board" };

/** ?who=all|mine|unassigned|<profile id>: whose tasks to show. Leads start on everyone's, reviewers on their own. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const [data, { who }] = await Promise.all([serverBackend.board(), searchParams]);
  return <BoardView data={data} who={who || (data.isLead ? "all" : "mine")} />;
}
