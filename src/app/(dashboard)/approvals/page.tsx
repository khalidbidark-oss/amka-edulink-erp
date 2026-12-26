import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { ApprovalsClient } from "@/components/modules/approvals-client";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(user.role)) {
    redirect("/dashboard");
  }

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const [colleges, courses, sessions] = await Promise.all([
    db.college.findMany({
      where: {
        isActive: true,
        ...(!isSuperAdmin && user.collegeId ? { id: user.collegeId } : {}),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    db.course.findMany({
      where: {
        isActive: true,
        ...(!isSuperAdmin && user.collegeId ? { collegeId: user.collegeId } : {}),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, level: true, collegeId: true },
    }),
    db.academicSession.findMany({
      where: {
        isActive: true,
        ...(!isSuperAdmin && user.collegeId
          ? { OR: [{ collegeId: user.collegeId }, { collegeId: null }] }
          : {}),
      },
      orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
      select: { id: true, label: true, collegeId: true, isCurrent: true },
    }),
  ]);

  return (
    <ApprovalsClient
      role={user.role}
      isSuperAdmin={isSuperAdmin}
      canApproveAgents={isSuperAdmin || user.role === "COLLEGE_ADMIN"}
      colleges={colleges}
      courses={courses}
      sessions={sessions}
    />
  );
}
