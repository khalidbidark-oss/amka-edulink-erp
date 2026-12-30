import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentReportsClient } from "@/components/modules/agent-reports-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalReportsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents/reports");
  return <AgentReportsClient agentPortalMode />;
}
