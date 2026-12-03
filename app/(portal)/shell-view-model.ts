"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { signOut } from "@/lib/actions/auth";

export function useShellViewModel(isAdmin: boolean) {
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
    staffNav: isAdmin ? [item("/admin", "Task board", true), item("/admin/customers", "Customers")] : null,
    signingOut,
    signOut: () =>
      start(async () => {
        await signOut();
        router.replace("/sign-in");
        router.refresh();
      }),
  };
}
