import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { InviteView } from "./view";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, invites] = await Promise.all([serverBackend.me(), serverBackend.myInvites()]);
  return <InviteView invite={invites.find((i) => i.id === id) ?? null} email={me?.email ?? ""} />;
}
