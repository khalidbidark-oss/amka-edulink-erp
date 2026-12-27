import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { ReportsClient } from "@/components/modules/reports-client";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const hasReports =
    isSuperAdmin ||
    (user.effectiveModules ?? []).includes("reports") ||
    hasPermission(user.role, "reports:export");
  if (!hasReports) redirect(user.firstAccessibleRoute || "/dashboard");

  return (
    <ReportsClient
      isSuperAdmin={isSuperAdmin}
      role={user.role}
      effectiveModules={user.effectiveModules ?? []}
    />
  );
}
