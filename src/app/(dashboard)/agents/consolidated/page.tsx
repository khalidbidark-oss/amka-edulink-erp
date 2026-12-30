import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AgentConsolidatedClient } from "@/components/modules/agent-consolidated-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentConsolidatedPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (!hasPermission(user.role, "agents:read")) redirect("/dashboard");

  return <AgentConsolidatedClient />;
}
