import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";
import { StaffView } from "./view";

export const metadata: Metadata = { title: "Staff" };

// Leads only; the database refuses everyone else anyway.
export default async function StaffPage() {
  const me = await serverBackend.me();
  if (me?.staffRole !== "lead") notFound();
  return <StaffView data={await serverBackend.staffScreen()} />;
}
