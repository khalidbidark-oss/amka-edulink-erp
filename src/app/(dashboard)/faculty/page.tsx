import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { FacultyClient } from "@/components/modules/faculty-client";

export const dynamic = "force-dynamic";

export default async function FacultyPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "attendance:read")) redirect("/dashboard");

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const canManage = isSuperAdmin || user.role === "COLLEGE_ADMIN";
  const canExport = hasPermission(user.role, "reports:export");

  const [colleges, courses, masterCourses] = await Promise.all([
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
      select: { id: true, name: true, code: true, collegeId: true, masterCourseId: true },
    }),
    db.masterCourse.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  return (
    <FacultyClient
      isSuperAdmin={isSuperAdmin}
      canManage={canManage}
      canExport={canExport}
      colleges={colleges}
      courses={courses}
      masterCourses={masterCourses}
    />
  );
}
