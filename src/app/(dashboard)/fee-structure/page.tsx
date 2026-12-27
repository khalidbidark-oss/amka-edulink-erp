import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { FeeStructureClient } from "@/components/modules/fee-structure/fee-structure-client";

export const dynamic = "force-dynamic";

export default async function FeeStructurePage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    collegeId?: string;
    courseId?: string;
    sessionId?: string;
  }>;
}) {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "fees_structure:read")) redirect("/dashboard");

  const sp = await searchParams;
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const initialTab =
    sp.tab === "heads" || sp.tab === "sync" || sp.tab === "plans" ? sp.tab : "plans";

  const [colleges, sessions] = await Promise.all([
    db.college.findMany({
      where:
        isSuperAdmin || !user.collegeId ? { isActive: true } : { id: user.collegeId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        code: true,
        university: { select: { name: true, code: true } },
      },
    }),
    db.academicSession.findMany({
      where: {
        isActive: true,
        ...(!isSuperAdmin && user.collegeId
          ? { OR: [{ collegeId: user.collegeId }, { collegeId: null }] }
          : {}),
      },
      orderBy: [{ isCurrent: "desc" }, { status: "asc" }, { startDate: "desc" }],
      select: { id: true, label: true, collegeId: true, isCurrent: true },
    }),
  ]);

  return (
    <FeeStructureClient
      role={user.role}
      isSuperAdmin={isSuperAdmin}
      canWriteFee={hasPermission(user.role, "fees_structure:write")}
      canManageSync={hasPermission(user.role, "fees:manage")}
      colleges={colleges}
      sessions={sessions}
      initialTab={initialTab}
      initialCollegeId={sp.collegeId || colleges[0]?.id || ""}
      initialCourseId={sp.courseId || ""}
      initialSessionId={
        sp.sessionId || sessions.find((s) => s.isCurrent)?.id || sessions[0]?.id || ""
      }
    />
  );
}
