import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { StudentsClient } from "@/components/modules/students-client";

export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "students:read")) redirect("/dashboard");

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const canEdit =
    isSuperAdmin ||
    user.role === "COLLEGE_ADMIN" ||
    user.role === "ADMISSION_STAFF";
  const canExport = hasPermission(user.role, "reports:export");
  const canLoadMaster = user.role !== "STUDENT";

  const [colleges, courses, sessions, agents] = canLoadMaster
    ? await Promise.all([
        db.college.findMany({
          where:
            isSuperAdmin || user.role === "AGENT" || !user.collegeId
              ? { isActive: true }
              : { id: user.collegeId },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        }),
        db.course.findMany({
          where:
            isSuperAdmin || user.role === "AGENT" || !user.collegeId
              ? { isActive: true }
              : { collegeId: user.collegeId, isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, collegeId: true },
        }),
        db.academicSession.findMany({
          where:
            isSuperAdmin || user.role === "AGENT" || !user.collegeId
              ? undefined
              : { OR: [{ collegeId: user.collegeId }, { collegeId: null }] },
          orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
          select: { id: true, label: true, collegeId: true },
        }),
        hasPermission(user.role, "agents:read") && user.role !== "AGENT"
          ? db.agentProfile.findMany({
              where: { isActive: true },
              orderBy: { agentCode: "asc" },
              select: { id: true, agentCode: true, agencyName: true },
            })
          : Promise.resolve([]),
      ])
    : [[], [], [], []];

  return (
    <StudentsClient
      role={user.role}
      isSuperAdmin={isSuperAdmin}
      canEdit={canEdit}
      canExport={canExport}
      colleges={colleges}
      courses={courses}
      sessions={sessions}
      agents={agents}
    />
  );
}
