import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalFixedRatesClient } from "@/components/modules/agent-portal/fixed-rates-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalFixedRatesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents/fixed-rates");
  return <AgentPortalFixedRatesClient />;
}
