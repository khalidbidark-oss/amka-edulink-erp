import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AgentFixedRatesClient } from "@/components/modules/agent-fixed-rates-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentFixedRatesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal/fixed-rates");
  if (!hasPermission(user.role, "agents:read")) {
    redirect("/dashboard");
  }

  return (
    <AgentFixedRatesClient
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canManage={hasPermission(user.role, "agents:manage")}
    />
  );
}
