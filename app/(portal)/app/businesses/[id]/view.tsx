"use client";

import { BusinessScreen } from "@/components/business/business-screen";
import type { BusinessScreen as Data } from "@/lib/models";
import { useBusinessViewModel } from "./view-model";

export function BusinessView({ data, welcome }: { data: Data; welcome: boolean }) {
  const vm = useBusinessViewModel(data);
  return <BusinessScreen data={data} welcome={welcome} {...vm} />;
}
