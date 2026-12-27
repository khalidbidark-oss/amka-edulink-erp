import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AgentsClient } from "@/components/modules/agents-client";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (!hasPermission(user.role, "agents:read") && !hasPermission(user.role, "commissions:read")) {
    redirect("/dashboard");
  }
  const canViewEnquiries =
    user.role === "SUPER_ADMIN" ||
    user.role === "COLLEGE_ADMIN" ||
    user.role === "ADMISSION_STAFF";

  return (
    <AgentsClient
      role={user.role}
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canManageAgents={hasPermission(user.role, "agents:manage")}
      canReadCommissions={hasPermission(user.role, "commissions:read")}
      canManageRules={hasPermission(user.role, "commissions:manage")}
      canPayout={hasPermission(user.role, "commissions:payout")}
      canViewEnquiries={canViewEnquiries}
    />
  );
}
