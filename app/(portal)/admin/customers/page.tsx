import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { CustomersView } from "./view";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage() {
  const [me, rows] = await Promise.all([serverBackend.me(), serverBackend.customers()]);
  return <CustomersView rows={rows} isLead={me?.staffRole === "lead"} />;
}
