import { notFound } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";

// Staff pages. The database refuses staff actions from anyone else anyway; this just hides the pages.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await serverBackend.me();
  if (!me?.isAdmin) notFound();
  return children;
}
