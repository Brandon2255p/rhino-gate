"use client";

import { CustomersScreen } from "@/components/admin/customers-screen";
import type { CustomerRow } from "@/lib/models";
import { useCustomersViewModel } from "./view-model";

export function CustomersView({ rows }: { rows: CustomerRow[] }) {
  const vm = useCustomersViewModel();
  return <CustomersScreen rows={rows} {...vm} />;
}
