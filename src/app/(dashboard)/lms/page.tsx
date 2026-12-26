import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { LmsClient } from "@/components/modules/lms-client";

export const dynamic = "force-dynamic";

export default async function LmsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "lms:read")) redirect("/dashboard");
  return (
    <LmsClient
      canManage={hasPermission(user.role, "lms:manage")}
      canSubmit={hasPermission(user.role, "lms:submit")}
    />
  );
}
