"use client";

import { BoardScreen } from "@/components/admin/board-screen";
import type { BoardScreen as Data } from "@/lib/models";
import { useBoardViewModel } from "./view-model";

export function BoardView({ data }: { data: Data }) {
  const vm = useBoardViewModel();
  return <BoardScreen data={data} {...vm} />;
}
