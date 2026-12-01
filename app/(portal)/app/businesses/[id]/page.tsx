import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";
import { BusinessView } from "./view";

export const metadata: Metadata = { title: "Business" };

export default async function BusinessPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ welcome?: string }> }) {
  const [{ id }, { welcome }] = await Promise.all([params, searchParams]);
  const data = await serverBackend.business(id);
  if (!data) notFound();
  return <BusinessView data={data} welcome={welcome === "1"} />;
}
