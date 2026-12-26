import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { ExamsClient } from "@/components/modules/exams-client";

export const dynamic = "force-dynamic";

export default async function ExamsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "exams:read")) redirect("/dashboard");
  return (
    <ExamsClient
      canManage={hasPermission(user.role, "exams:manage")}
      canEnterMarks={hasPermission(user.role, "exams:marks")}
      canPublish={hasPermission(user.role, "exams:publish")}
    />
  );
}
