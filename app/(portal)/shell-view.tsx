"use client";

import { AppShell } from "@/components/shell/app-shell";
import type { StaffRole } from "@/lib/models";
import { useShellViewModel } from "./shell-view-model";

export function ShellView({ name, staffRole, children }: { name: string; staffRole: StaffRole | null; children: React.ReactNode }) {
  const vm = useShellViewModel(staffRole);
  return (
    <AppShell customerNav={vm.customerNav} staffNav={vm.staffNav} userName={name} onSignOut={vm.signOut} signingOut={vm.signingOut}>
      {children}
    </AppShell>
  );
}
