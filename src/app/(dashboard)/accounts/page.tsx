import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AccountsClient } from "@/components/modules/accounts-client";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "accounts:read")) redirect("/dashboard");
  return (
    <AccountsClient
      canWrite={hasPermission(user.role, "accounts:write")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
