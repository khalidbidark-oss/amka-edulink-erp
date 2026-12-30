import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { CollegePaymentsClient } from "@/components/modules/college-payments-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function CollegePaymentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (!hasPermission(user.role, "agents:read")) redirect("/dashboard");

  return (
    <CollegePaymentsClient
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canCreate={hasPermission(user.role, "agents:manage")}
    />
  );
}
