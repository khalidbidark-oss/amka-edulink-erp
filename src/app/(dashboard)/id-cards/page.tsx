import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { checkModuleActionAllowed } from "@/lib/module-access";
import { IdCardsClient } from "@/components/modules/id-cards-client";

export const dynamic = "force-dynamic";

export default async function IdCardsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const isStudent = user.role === "STUDENT";
  const canRead =
    isSuperAdmin ||
    isStudent ||
    user.effectiveModules.includes("id_cards") ||
    hasPermission(user.role, "idcards:read");

  if (!canRead) redirect(user.firstAccessibleRoute || "/dashboard");

  const moduleCreateOk =
    isSuperAdmin ||
    checkModuleActionAllowed({
      role: user.role,
      effectiveModules: user.effectiveModules,
      moduleActions: user.moduleActions ?? null,
      moduleKey: "id_cards",
      action: "create",
    });

  return (
    <IdCardsClient
      userRole={user.role}
      isSuperAdmin={isSuperAdmin}
      canManage={isSuperAdmin || (hasPermission(user.role, "idcards:manage") && moduleCreateOk)}
      studentProfileId={user.studentProfileId ?? null}
    />
  );
}
