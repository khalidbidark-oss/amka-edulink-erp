import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AccountsClient } from "@/components/modules/accounts-client";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const hasAccountsModule = isSuperAdmin || (user.effectiveModules ?? []).includes("accounts");
  if (!hasAccountsModule && !hasPermission(user.role, "accounts:read")) {
    redirect(user.firstAccessibleRoute || "/dashboard");
  }

  return (
    <AccountsClient
      isSuperAdmin={isSuperAdmin}
      canWrite={isSuperAdmin || hasPermission(user.role, "accounts:write")}
      canExport={isSuperAdmin || hasPermission(user.role, "reports:export")}
    />
  );
}
