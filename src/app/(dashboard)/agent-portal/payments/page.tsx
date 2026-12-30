import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalPaymentsClient } from "@/components/modules/agent-portal/payments-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalPaymentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents/payments");
  return <AgentPortalPaymentsClient />;
}
