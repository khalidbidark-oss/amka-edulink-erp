import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { UsersClient } from "@/components/modules/users-client";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "users:read")) redirect("/dashboard");
  return (
    <UsersClient
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canWrite={hasPermission(user.role, "users:write")}
    />
  );
}
