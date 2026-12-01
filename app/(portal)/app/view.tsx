"use client";

import { HomeScreen } from "@/components/home/home-screen";
import type { HomeScreen as Data } from "@/lib/models";
import { useHomeViewModel } from "./view-model";

export function HomeView({ data }: { data: Data }) {
  const vm = useHomeViewModel();
  return <HomeScreen data={data} {...vm} />;
}
