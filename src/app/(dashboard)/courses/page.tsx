import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { CoursesHubClient } from "@/components/modules/courses/courses-hub-client";

export const dynamic = "force-dynamic";

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; collegeId?: string }>;
}) {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "courses:read")) redirect("/dashboard");

  const sp = await searchParams;
  if (sp.tab === "fees") {
    redirect(
      sp.collegeId
        ? `/fee-structure?tab=plans&collegeId=${encodeURIComponent(sp.collegeId)}`
        : "/fee-structure"
    );
  }

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const initialTab =
    sp.tab === "assign" || sp.tab === "matrix" || sp.tab === "master"
      ? sp.tab
      : sp.collegeId
        ? "assign"
        : "master";

  const colleges = await db.college.findMany({
    where:
      isSuperAdmin || !user.collegeId
        ? { isActive: true }
        : { id: user.collegeId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      university: { select: { name: true, code: true } },
    },
  });

  return (
    <CoursesHubClient
      isSuperAdmin={isSuperAdmin}
      canWriteCourse={hasPermission(user.role, "courses:write")}
      canReadFeeStructure={hasPermission(user.role, "fees_structure:read")}
      canExport={hasPermission(user.role, "reports:export")}
      colleges={colleges}
      initialTab={initialTab}
      initialCollegeId={sp.collegeId || colleges[0]?.id || ""}
    />
  );
}
