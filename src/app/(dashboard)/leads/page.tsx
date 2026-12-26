import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { LeadsClient } from "@/components/modules/leads-client";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "leads:read")) redirect("/dashboard");
  return (
    <LeadsClient
      role={user.role}
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canWrite={hasPermission(user.role, "leads:write")}
      canConvert={hasPermission(user.role, "leads:convert")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
