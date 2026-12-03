"use client";

import { StaffScreen } from "@/components/admin/staff-screen";
import type { StaffScreen as Data } from "@/lib/models";
import { useStaffViewModel } from "./view-model";

export function StaffView({ data }: { data: Data }) {
  const vm = useStaffViewModel();
  return <StaffScreen data={data} {...vm} />;
}
