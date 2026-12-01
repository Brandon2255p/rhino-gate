import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";
import { PullView } from "./view";

export const metadata: Metadata = { title: "Pull request" };

export default async function PullPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await serverBackend.pull(id);
  if (!data) notFound();
  return <PullView data={data} />;
}
