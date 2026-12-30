import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalDashboard } from "@/components/modules/agent-portal/dashboard-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalHomePage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalDashboard />;
}
