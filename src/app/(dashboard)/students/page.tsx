import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { StudentsClient } from "@/components/modules/students-client";

export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "students:read")) redirect("/dashboard");
  return (
    <StudentsClient
      role={user.role}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
