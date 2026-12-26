import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { PromoteStudentsClient } from "@/components/modules/students/promote-students-client";

export const dynamic = "force-dynamic";

export default async function PromoteStudentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  if (!isSuperAdmin && user.role !== "COLLEGE_ADMIN") redirect("/students");

  const [colleges, courses, sessions] = await Promise.all([
    db.college.findMany({
      where: isSuperAdmin || !user.collegeId ? { isActive: true } : { id: user.collegeId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    db.course.findMany({
      where:
        isSuperAdmin || !user.collegeId
          ? { isActive: true }
          : { collegeId: user.collegeId, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, collegeId: true, durationMonths: true },
    }),
    db.academicSession.findMany({
      where:
        isSuperAdmin || !user.collegeId
          ? undefined
          : { OR: [{ collegeId: user.collegeId }, { collegeId: null }] },
      orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
      select: { id: true, label: true, collegeId: true, status: true, isCurrent: true },
    }),
  ]);

  return (
    <PromoteStudentsClient
      isSuperAdmin={isSuperAdmin}
      colleges={colleges}
      courses={courses}
      sessions={sessions}
    />
  );
}
