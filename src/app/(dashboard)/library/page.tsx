import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { checkModuleActionAllowed } from "@/lib/module-access";
import { LibraryClient } from "@/components/modules/library-client";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const isStudent = user.role === "STUDENT";
  const canRead =
    isSuperAdmin ||
    isStudent ||
    user.effectiveModules.includes("library") ||
    hasPermission(user.role, "library:read");
  if (!canRead) redirect(user.firstAccessibleRoute || "/dashboard");

  const moduleCreateOk =
    isSuperAdmin ||
    checkModuleActionAllowed({
      role: user.role,
      effectiveModules: user.effectiveModules,
      moduleActions: user.moduleActions ?? null,
      moduleKey: "library",
      action: "create",
    });

  return (
    <LibraryClient
      userRole={user.role}
      isSuperAdmin={isSuperAdmin}
      canManage={isSuperAdmin || (hasPermission(user.role, "library:manage") && moduleCreateOk)}
    />
  );
}
