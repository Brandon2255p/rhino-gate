"use client";

import { BusinessWizard } from "@/components/business/business-wizard";
import { useNewBusinessViewModel } from "./view-model";

export function NewBusinessView({ accountId, accountName }: { accountId: string; accountName: string }) {
  const vm = useNewBusinessViewModel(accountId);
  return <BusinessWizard accountName={accountName} {...vm} />;
}
