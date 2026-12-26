import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { SessionsClient } from "@/components/modules/sessions-client";

export const dynamic = "force-dynamic";

export default async function SessionsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "sessions:read")) redirect("/dashboard");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  return (
    <SessionsClient
      isSuperAdmin={isSuperAdmin}
      canWrite={hasPermission(user.role, "sessions:write")}
    />
  );
}
