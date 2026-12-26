import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { CoursesClient } from "@/components/modules/courses-client";

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "courses:read")) redirect("/dashboard");
  return (
    <CoursesClient
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canWriteCourse={hasPermission(user.role, "courses:write")}
      canWriteFee={hasPermission(user.role, "fees_structure:write")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
