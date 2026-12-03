"use client";

import { BoardScreen } from "@/components/admin/board-screen";
import type { BoardFilter, BoardScreen as Data } from "@/lib/models";
import { useBoardViewModel } from "./view-model";

export function BoardView({ data, who }: { data: Data; who: BoardFilter }) {
  const vm = useBoardViewModel();
  return <BoardScreen data={data} who={who} {...vm} />;
}
