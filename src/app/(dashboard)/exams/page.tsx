import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { checkModuleActionAllowed } from "@/lib/module-access";
import { ExamsClient } from "@/components/modules/exams-client";

export const dynamic = "force-dynamic";

export default async function ExamsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const isStudent = user.role === "STUDENT";
  const canRead =
    isSuperAdmin ||
    isStudent ||
    user.effectiveModules.includes("exams") ||
    hasPermission(user.role, "exams:read");

  if (!canRead) redirect(user.firstAccessibleRoute || "/dashboard");

  const moduleCreateOk =
    isSuperAdmin ||
    checkModuleActionAllowed({
      role: user.role,
      effectiveModules: user.effectiveModules,
      moduleActions: user.moduleActions ?? null,
      moduleKey: "exams",
      action: "create",
    });

  return (
    <ExamsClient
      userRole={user.role}
      isSuperAdmin={isSuperAdmin}
      canManage={isSuperAdmin || (hasPermission(user.role, "exams:manage") && moduleCreateOk)}
      canEnterMarks={isSuperAdmin || (hasPermission(user.role, "exams:marks") && moduleCreateOk)}
      canPublish={isSuperAdmin}
      studentProfileId={user.studentProfileId ?? null}
    />
  );
}
