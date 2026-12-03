import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";
import { ReviewView } from "./view";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, code] = await Promise.all([serverBackend.reviewScreen(id), serverBackend.codeSnapshot(id)]);
  if (!data) notFound();
  return <ReviewView data={data} code={code} />;
}
