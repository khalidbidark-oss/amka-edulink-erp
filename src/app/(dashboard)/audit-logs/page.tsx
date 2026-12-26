import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AuditLogsClient } from "@/components/modules/audit-logs-client";

export const dynamic = "force-dynamic";

export default async function AuditLogsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "audit:read")) redirect("/dashboard");
  return <AuditLogsClient isSuperAdmin={user.role === "SUPER_ADMIN"} />;
}
