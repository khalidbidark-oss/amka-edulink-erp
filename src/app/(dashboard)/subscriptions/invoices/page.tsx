import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { InvoicesClient } from "@/components/modules/subscriptions/invoices-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function SubscriptionInvoicesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  return <InvoicesClient />;
}
