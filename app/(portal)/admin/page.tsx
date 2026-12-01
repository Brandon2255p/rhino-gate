import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { BoardView } from "./view";

export const metadata: Metadata = { title: "Task board" };

export default async function BoardPage() {
  return <BoardView data={await serverBackend.board()} />;
}
