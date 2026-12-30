import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AgentRequestsClient } from "@/components/modules/agent-requests-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentRequestsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (!hasPermission(user.role, "agents:read")) {
    redirect("/dashboard");
  }

  return (
    <AgentRequestsClient
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canManage={hasPermission(user.role, "agents:manage")}
    />
  );
}
