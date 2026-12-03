import type { Metadata } from "next";
import { headers } from "next/headers";
import { serverBackend } from "@/lib/backend/server";
import { TeamView } from "./view";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const [data, h] = await Promise.all([serverBackend.teamScreen(), headers()]);
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return <TeamView data={data} origin={origin.replace(/\/$/, "")} />;
}
