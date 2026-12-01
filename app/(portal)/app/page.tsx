import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { HomeView } from "./view";

export const metadata: Metadata = { title: "Your businesses" };

export default async function AppHome() {
  return <HomeView data={await serverBackend.home()} />;
}
