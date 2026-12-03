import { redirect } from "next/navigation";
import { serverBackend } from "@/lib/backend/server";
import { ShellView } from "./shell-view";

export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await serverBackend.me();
  if (!me) redirect("/sign-in");
  return (
    <ShellView name={me.name || me.email} staffRole={me.staffRole}>
      {children}
    </ShellView>
  );
}
