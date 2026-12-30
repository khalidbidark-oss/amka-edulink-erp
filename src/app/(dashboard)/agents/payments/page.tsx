import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AgentPaymentsClient } from "@/components/modules/agent-payments-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPaymentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal/payments");
  if (!hasPermission(user.role, "agents:read")) {
    redirect("/dashboard");
  }

  return (
    <AgentPaymentsClient
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canCreate={hasPermission(user.role, "agents:manage")}
    />
  );
}
