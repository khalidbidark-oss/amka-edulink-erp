import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AgentReportsClient } from "@/components/modules/agent-reports-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentReportsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal/reports");
  if (!hasPermission(user.role, "agents:read")) {
    redirect("/dashboard");
  }

  return <AgentReportsClient />;
}
