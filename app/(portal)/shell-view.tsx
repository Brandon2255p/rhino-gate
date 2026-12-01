"use client";

import { AppShell } from "@/components/shell/app-shell";
import { useShellViewModel } from "./shell-view-model";

export function ShellView({ name, isAdmin, children }: { name: string; isAdmin: boolean; children: React.ReactNode }) {
  const vm = useShellViewModel(isAdmin);
  return (
    <AppShell customerNav={vm.customerNav} staffNav={vm.staffNav} userName={name} onSignOut={vm.signOut} signingOut={vm.signingOut}>
      {children}
    </AppShell>
  );
}
