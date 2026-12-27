import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { checkModuleActionAllowed } from "@/lib/module-access";
import { LmsClient } from "@/components/modules/lms-client";

export const dynamic = "force-dynamic";

export default async function LmsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const isStudent = user.role === "STUDENT";
  const canRead =
    isSuperAdmin ||
    isStudent ||
    user.effectiveModules.includes("lms") ||
    hasPermission(user.role, "lms:read");
  if (!canRead) redirect(user.firstAccessibleRoute || "/dashboard");

  const moduleCreateOk =
    isSuperAdmin ||
    checkModuleActionAllowed({
      role: user.role,
      effectiveModules: user.effectiveModules,
      moduleActions: user.moduleActions ?? null,
      moduleKey: "lms",
      action: "create",
    });

  return (
    <LmsClient
      userRole={user.role}
      isSuperAdmin={isSuperAdmin}
      canManage={isSuperAdmin || (hasPermission(user.role, "lms:manage") && moduleCreateOk)}
    />
  );
}
