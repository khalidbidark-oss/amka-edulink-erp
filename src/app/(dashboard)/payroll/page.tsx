import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { PayrollClient } from "@/components/modules/payroll-client";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "payroll:read")) redirect("/dashboard");
  return (
    <PayrollClient
      canManagePayroll={hasPermission(user.role, "payroll:manage")}
      canApplyLeave={hasPermission(user.role, "leaves:apply")}
      canApproveLeave={hasPermission(user.role, "leaves:approve")}
    />
  );
}
