import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { PayrollClient } from "@/components/modules/payroll-client";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  if (!isSuperAdmin && !hasPermission(user.role, "payroll:read")) {
    redirect("/dashboard");
  }

  const canManagePayroll = isSuperAdmin || hasPermission(user.role, "payroll:manage");
  const [colleges, accountBooks] = canManagePayroll
    ? await Promise.all([
        db.college.findMany({
          where: isSuperAdmin || !user.collegeId ? { isActive: true } : { id: user.collegeId },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        }),
        db.accountBook.findMany({
          where: { isActive: true },
          orderBy: [{ isDefault: "desc" }, { name: "asc" }],
          include: { college: { select: { name: true, code: true } } },
        }),
      ])
    : [[], []];

  return (
    <PayrollClient
      isSuperAdmin={isSuperAdmin}
      canManagePayroll={canManagePayroll}
      canApplyLeave={hasPermission(user.role, "leaves:apply")}
      canApproveLeave={isSuperAdmin || hasPermission(user.role, "leaves:approve")}
      colleges={colleges}
      accountBooks={accountBooks.map((b) => ({
        id: b.id,
        label: b.isTrustHq ? `${b.name} — AMKA EduLink HQ` : `${b.name} — ${b.college.name}`,
      }))}
    />
  );
}
