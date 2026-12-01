"use client";

import { PullScreen } from "@/components/pulls/pull-screen";
import type { PullDetail } from "@/lib/models";
import { useCopy } from "@/app/(portal)/use-copy";

export function PullView({ data }: { data: PullDetail }) {
  const copy = useCopy();
  return <PullScreen data={data} {...copy} />;
}
