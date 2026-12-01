import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { appInstallUrl, signInstallState } from "@/lib/github";
import { ConnectView } from "./view";

export const metadata: Metadata = { title: "GitHub & repos" };

type Flash = { linked?: string; pending?: string; error?: string; message?: string; updated?: string };

export default async function ConnectPage({ searchParams }: { searchParams: Promise<Flash> }) {
  const [data, me, flash] = await Promise.all([serverBackend.connect(), serverBackend.me(), searchParams]);
  // one signed install link per account: GitHub hands the state back, so we know where the install belongs
  const installUrls: Record<string, string | null> = {};
  for (const acc of data.accounts) {
    installUrls[acc.id] = data.appInstallUrl && me && process.env.USE_STUB_DATABASE !== "true" ? appInstallUrl(signInstallState(acc.id, me.id)) : data.appInstallUrl;
  }
  return <ConnectView data={data} installUrls={installUrls} flash={flash} />;
}
