import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { checkModuleActionAllowed } from "@/lib/module-access";
import { TimetableClient } from "@/components/modules/timetable-client";

export const dynamic = "force-dynamic";

export default async function TimetablePage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const canRead =
    isSuperAdmin ||
    user.effectiveModules.includes("timetable");
  if (!canRead) redirect(user.firstAccessibleRoute || "/dashboard");

  const canWrite =
    isSuperAdmin ||
    (checkModuleActionAllowed({
      role: user.role,
      effectiveModules: user.effectiveModules,
      moduleActions: user.moduleActions ?? null,
      moduleKey: "timetable",
      action: "create",
    }) &&
      ["COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(user.role));

  return (
    <TimetableClient
      userRole={user.role}
      isSuperAdmin={isSuperAdmin}
      canWrite={canWrite}
      userCollegeId={user.collegeId}
    />
  );
}
