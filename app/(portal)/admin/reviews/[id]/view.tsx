"use client";

import { ReviewScreen } from "@/components/admin/review-screen";
import type { ReviewScreen as Data } from "@/lib/models";
import { useCopy } from "@/app/(portal)/use-copy";
import { useReviewViewModel } from "./view-model";

export function ReviewView({ data }: { data: Data }) {
  const vm = useReviewViewModel(data);
  const copy = useCopy();
  return <ReviewScreen data={data} {...vm} {...copy} />;
}
