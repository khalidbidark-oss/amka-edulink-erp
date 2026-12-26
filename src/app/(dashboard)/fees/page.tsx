import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { FeesClient } from "@/components/modules/fees-client";

export const dynamic = "force-dynamic";

export default async function FeesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "fees:read")) redirect("/dashboard");
  return (
    <FeesClient
      role={user.role}
      canManage={hasPermission(user.role, "fees:manage")}
      canPay={hasPermission(user.role, "fees:pay")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
