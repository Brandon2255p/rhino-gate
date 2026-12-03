"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { signOut } from "@/lib/actions/auth";
import type { StaffRole } from "@/lib/models";

export function useShellViewModel(staffRole: StaffRole | null) {
  const path = usePathname();
  const router = useRouter();
  const [signingOut, start] = useTransition();
  const item = (href: string, label: string, exact = false) => ({
    href,
    label,
    active: exact ? path === href : path === href || path.startsWith(href + "/"),
  });
  return {
    customerNav: [item("/app", "Businesses", true), item("/app/connect", "GitHub & repos"), item("/app/team", "Team")],
    staffNav: staffRole
      ? [item("/admin", "Task board", true), item("/admin/customers", "Customers"), ...(staffRole === "lead" ? [item("/admin/staff", "Staff")] : [])]
      : null,
    signingOut,
    signOut: () =>
      start(async () => {
        await signOut();
        router.replace("/sign-in");
        router.refresh();
      }),
  };
}
