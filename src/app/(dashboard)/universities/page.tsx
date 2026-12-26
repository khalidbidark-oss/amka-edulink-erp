import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { UniversitiesClient } from "@/components/modules/universities-client";

export const dynamic = "force-dynamic";

export default async function UniversitiesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "universities:read")) redirect("/dashboard");
  return <UniversitiesClient canWrite={hasPermission(user.role, "universities:write")} />;
}
