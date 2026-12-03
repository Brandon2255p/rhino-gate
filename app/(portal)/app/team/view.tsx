"use client";

import { TeamScreen } from "@/components/team/team-screen";
import type { TeamScreen as Data } from "@/lib/models";
import { useCopy } from "@/app/(portal)/use-copy";
import { useTeamViewModel } from "./view-model";

export function TeamView({ data, origin }: { data: Data; origin: string }) {
  const vm = useTeamViewModel();
  const copy = useCopy();
  return <TeamScreen data={data} origin={origin} {...vm} {...copy} />;
}
