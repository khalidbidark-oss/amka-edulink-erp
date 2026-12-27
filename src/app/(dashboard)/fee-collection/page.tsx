import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { FeesClient } from "@/components/modules/fees-client";

export const dynamic = "force-dynamic";

export default async function FeeCollectionPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "fees:read")) redirect("/dashboard");

  const sp = await searchParams;
  const tabParam = (sp.tab ?? "").toLowerCase();
  const initialTab =
    tabParam === "receipts" ||
    tabParam === "dues" ||
    tabParam === "daybook" ||
    tabParam === "heads" ||
    tabParam === "accounts"
      ? (tabParam as "accounts" | "heads" | "receipts" | "dues" | "daybook")
      : "accounts";

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const [colleges, courses, sessions] = await Promise.all([
    isSuperAdmin
      ? db.college.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        })
      : Promise.resolve([]),
    user.role !== "STUDENT"
      ? db.course.findMany({
          where: {
            isActive: true,
            ...(!isSuperAdmin && user.collegeId ? { collegeId: user.collegeId } : {}),
          },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, collegeId: true },
        })
      : Promise.resolve([]),
    user.role !== "STUDENT"
      ? db.academicSession.findMany({
          where: {
            isActive: true,
            ...(!isSuperAdmin && user.collegeId
              ? { OR: [{ collegeId: user.collegeId }, { collegeId: null }] }
              : {}),
          },
          orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
          select: { id: true, label: true, collegeId: true },
        })
      : Promise.resolve([]),
  ]);

  return (
    <FeesClient
      role={user.role}
      isSuperAdmin={isSuperAdmin}
      collectorName={user.fullName}
      canManage={hasPermission(user.role, "fees:manage")}
      canPay={hasPermission(user.role, "fees:pay")}
      canExport={hasPermission(user.role, "reports:export")}
      colleges={colleges}
      courses={courses}
      sessions={sessions}
      initialTab={initialTab}
    />
  );
}
