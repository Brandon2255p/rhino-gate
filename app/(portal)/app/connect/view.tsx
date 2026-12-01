"use client";

import { ConnectScreen } from "@/components/connect/connect-screen";
import type { ConnectScreen as Data } from "@/lib/models";
import { useConnectViewModel } from "./view-model";

export function ConnectView({
  data,
  installUrls,
  flash,
}: {
  data: Data;
  installUrls: Record<string, string | null>;
  flash: { linked?: string; pending?: string; error?: string; message?: string; updated?: string };
}) {
  const vm = useConnectViewModel();
  return <ConnectScreen data={data} installUrls={installUrls} flash={flash} {...vm} />;
}
