import type { Metadata } from "next";
import { serverBackend } from "@/lib/backend/server";
import { CustomersView } from "./view";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage() {
  return <CustomersView rows={await serverBackend.customers()} />;
}
