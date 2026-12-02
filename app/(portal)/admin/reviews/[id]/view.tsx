"use client";

import { ReviewScreen } from "@/components/admin/review-screen";
import type { CodeSnapshot, ReviewScreen as Data } from "@/lib/models";
import { useCopy } from "@/app/(portal)/use-copy";
import { useReviewViewModel } from "./view-model";

export function ReviewView({ data, code }: { data: Data; code: CodeSnapshot | null }) {
  const { code: codeView, ...vm } = useReviewViewModel(data, code);
  const copy = useCopy();
  return <ReviewScreen data={data} code={{ snapshot: code, ...codeView }} {...vm} {...copy} />;
}
