import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";
import { NewBusinessView } from "./view";

export const metadata: Metadata = { title: "Add a business" };

export default async function NewBusinessPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const { account } = await searchParams;
  const home = await serverBackend.home();
  const target = home.accounts.find((a) => a.id === account) ?? home.accounts[0];
  if (!target) notFound();
  return <NewBusinessView accountId={target.id} accountName={target.name} />;
}
